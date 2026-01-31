/**
 * FinTrack Business Logic Service
 * This is a DIRECT PORT of frontend dataStore.ts
 * All business rules preserved exactly
 */

import prisma from '../prisma.js';
import { v4 as uuidv4 } from 'uuid';

// ============= AUDIT LOGGING =============
export async function logAudit(entityId: string, action: string, details: string): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        entity_id: entityId,
        action,
        details,
        timestamp: new Date()
      }
    });
  } catch (error) {
    console.error('Audit log failed:', error);
    // Don't throw - logging should not break main operations
  }
}

// ============= RECALCULATE LOAN (dataStore.ts lines 86-151) =============
export async function recalculateLoan(loanId: string): Promise<void> {
  const loan = await prisma.loan.findUnique({
    where: { loan_id: loanId },
    include: { schedule: { orderBy: { emi_number: 'asc' } } }
  });
  
  if (!loan) return;

  // Step 1: Reset all EMIs (lines 90-96)
  await prisma.emiSchedule.updateMany({
    where: { loan_id: loanId },
    data: {
      paid_principal: 0,
      paid_interest: 0,
      balance_amount: 0, // Will be updated per EMI
      status: 'Pending',
      last_updated_at: new Date(loan.created_date)
    }
  });

  // Reset balance_amount individually (since it varies per EMI)
  for (const emi of loan.schedule) {
    await prisma.emiSchedule.update({
      where: { emi_id: emi.emi_id },
      data: { balance_amount: emi.emi_amount }
    });
  }

  // Step 2: Delete old allocations (lines 98-99)
  const emiIds = loan.schedule.map(e => e.emi_id);
  await prisma.paymentAllocation.deleteMany({
    where: { emi_id: { in: emiIds } }
  });

  // Step 3: Get valid payments sorted by date (lines 101-103)
  const validPayments = await prisma.payment.findMany({
    where: { loan_id: loanId, is_deleted: false },
    orderBy: { payment_date: 'asc' }
  });

  // Step 4: Process each payment with FIFO allocation (lines 105-142)
  for (const payment of validPayments) {
    let remaining = payment.amount_paid;

    // Get fresh schedule state
    const currentSchedule = await prisma.emiSchedule.findMany({
      where: { loan_id: loanId },
      orderBy: { emi_number: 'asc' }
    });

    for (const emi of currentSchedule) {
      if (remaining <= 0) break;
      if (emi.status === 'Paid') continue;

      const emiRemainingInterest = Number((emi.interest_component - emi.paid_interest).toFixed(2));
      const emiRemainingPrincipal = Number((emi.principal_component - emi.paid_principal).toFixed(2));

      let interestAllocated = 0;
      let principalAllocated = 0;

      // Allocate to interest first (FIFO rule - lines 119-123)
      if (remaining > 0 && emiRemainingInterest > 0) {
        interestAllocated = Math.min(remaining, emiRemainingInterest);
        remaining = Number((remaining - interestAllocated).toFixed(2));
      }

      // Then allocate to principal (lines 125-129)
      if (remaining > 0 && emiRemainingPrincipal > 0) {
        principalAllocated = Math.min(remaining, emiRemainingPrincipal);
        remaining = Number((remaining - principalAllocated).toFixed(2));
      }

      if (interestAllocated > 0 || principalAllocated > 0) {
        const newPaidPrincipal = Number((emi.paid_principal + principalAllocated).toFixed(2));
        const newPaidInterest = Number((emi.paid_interest + interestAllocated).toFixed(2));
        const newBalance = Number((emi.emi_amount - (newPaidPrincipal + newPaidInterest)).toFixed(2));
        const newStatus = newBalance <= 0.01 ? 'Paid' : 'Partial';

        // Update EMI (lines 131-133)
        await prisma.emiSchedule.update({
          where: { emi_id: emi.emi_id },
          data: {
            paid_principal: newPaidPrincipal,
            paid_interest: newPaidInterest,
            balance_amount: newBalance,
            status: newStatus,
            last_updated_at: payment.created_at
          }
        });

        // Create allocation record (lines 135-141)
        await prisma.paymentAllocation.create({
          data: {
            allocation_id: uuidv4(),
            payment_id: payment.payment_id,
            emi_id: emi.emi_id,
            principal_allocated: principalAllocated,
            interest_allocated: interestAllocated
          }
        });
      }
    }
  }

  // Step 5: Update loan status (lines 145-150)
  const updatedSchedule = await prisma.emiSchedule.findMany({
    where: { loan_id: loanId }
  });
  
  const allPaid = updatedSchedule.every(e => e.status === 'Paid');
  
  if (loan.loan_status !== 'Deleted') {
    await prisma.loan.update({
      where: { loan_id: loanId },
      data: { loan_status: allPaid ? 'Closed' : 'Active' }
    });
  }
}

// ============= ADD PAYMENT (dataStore.ts lines 153-188) =============
export async function addPayment(payload: {
  loan_id: string;
  payment_date: string;
  amount_paid: number;
  payment_type: string;
  mode_splits: { mode: string; amount: number }[];
  collected_by: string;
  notes?: string;
}): Promise<string> {
  // Validate loan exists
  const loan = await prisma.loan.findUnique({
    where: { loan_id: payload.loan_id }
  });
  
  if (!loan) {
    throw new Error("Loan context not found.");
  }

  // Overpayment validation (lines 166-175)
  const totalPayable = loan.lending_amount + loan.interest_amount;
  const existingPayments = await prisma.payment.findMany({
    where: { loan_id: payload.loan_id, is_deleted: false }
  });
  const totalPaid = existingPayments.reduce((sum, p) => sum + p.amount_paid, 0);
  const outstanding = Number((totalPayable - totalPaid).toFixed(2));

  if (payload.amount_paid > outstanding + 0.01) {
    throw new Error(`Overpayment Violation: Maximum allowable payment is ₹${outstanding.toLocaleString()}`);
  }

  // Create payment (lines 177-187)
  const paymentId = uuidv4();
  await prisma.payment.create({
    data: {
      payment_id: paymentId,
      loan_id: payload.loan_id,
      payment_date: payload.payment_date,
      amount_paid: payload.amount_paid,
      payment_type: payload.payment_type,
      collected_by: payload.collected_by,
      notes: payload.notes,
      is_deleted: false,
      mode_splits: {
        create: payload.mode_splits.map(s => ({
          mode: s.mode,
          amount: s.amount
        }))
      }
    }
  });

  await recalculateLoan(payload.loan_id);
  
  const noteText = payload.notes ? ` Note: ${payload.notes}` : '';
  await logAudit(
    payload.loan_id, 
    'PAYMENT_ADD', 
    `Payment of ₹${payload.amount_paid} recorded (Mode: ${payload.mode_splits[0]?.mode || 'Cash'}).${noteText}`
  );

  return paymentId;
}

// ============= UPDATE PAYMENT (dataStore.ts lines 190-224) =============
export async function updatePayment(paymentId: string, payload: {
  payment_date: string;
  amount_paid: number;
  mode_splits: { mode: string; amount: number }[];
  notes?: string;
}): Promise<void> {
  const payment = await prisma.payment.findUnique({
    where: { payment_id: paymentId }
  });
  
  if (!payment) {
    throw new Error("Payment not found");
  }

  const loan = await prisma.loan.findUnique({
    where: { loan_id: payment.loan_id }
  });
  
  if (!loan) {
    throw new Error("Loan not found");
  }

  // Overpayment validation excluding self (lines 203-211)
  const totalPayable = loan.lending_amount + loan.interest_amount;
  const otherPayments = await prisma.payment.findMany({
    where: { 
      loan_id: payment.loan_id, 
      is_deleted: false,
      NOT: { payment_id: paymentId }
    }
  });
  const othersPaid = otherPayments.reduce((sum, p) => sum + p.amount_paid, 0);
  const outstanding = Number((totalPayable - othersPaid).toFixed(2));

  if (payload.amount_paid > outstanding + 0.01) {
    throw new Error(`Overpayment Violation: Maximum allowable update for this transaction is ₹${outstanding.toLocaleString()}`);
  }

  const oldAmount = payment.amount_paid;

  // Delete old mode splits
  await prisma.paymentModeSplit.deleteMany({
    where: { payment_id: paymentId }
  });

  // Update payment (lines 215-219)
  await prisma.payment.update({
    where: { payment_id: paymentId },
    data: {
      payment_date: payload.payment_date,
      amount_paid: payload.amount_paid,
      notes: payload.notes,
      created_at: new Date(),
      mode_splits: {
        create: payload.mode_splits.map(s => ({
          mode: s.mode,
          amount: s.amount
        }))
      }
    }
  });

  await recalculateLoan(payment.loan_id);
  await logAudit(
    payment.loan_id, 
    'PAYMENT_UPDATE', 
    `Payment #${paymentId.slice(0, 6)} updated from ₹${oldAmount} to ₹${payload.amount_paid}`
  );
}

// ============= DELETE PAYMENT (dataStore.ts lines 287-296) =============
export async function deletePayment(paymentId: string): Promise<void> {
  const payment = await prisma.payment.findUnique({
    where: { payment_id: paymentId }
  });
  
  if (!payment) return;

  await prisma.payment.update({
    where: { payment_id: paymentId },
    data: { is_deleted: true }
  });

  await recalculateLoan(payment.loan_id);
  await logAudit(
    payment.loan_id, 
    'PAYMENT_DELETE', 
    `Payment #${paymentId.slice(0, 6)} for ₹${payment.amount_paid} removed`
  );
}

// ============= ADD CATCHUP TO LOAN (dataStore.ts lines 226-285) =============
export async function addCatchupToLoan(params: {
  parent_loan_id: string;
  borrower_id: string;
  amount: number;
  emi: number;
  joining_week: number;
}): Promise<void> {
  const parent = await prisma.loan.findUnique({
    where: { loan_id: params.parent_loan_id },
    include: { schedule: true }
  });
  
  if (!parent) {
    throw new Error("Parent loan not found");
  }

  const missedEmis = params.joining_week - 1;
  const upfrontAmount = missedEmis * params.emi;

  // Calculate interest added (line 240)
  const totalInterestAdded = (params.emi * parent.tenure_value) - params.amount;

  // Update parent loan amounts (lines 241-243)
  await prisma.loan.update({
    where: { loan_id: params.parent_loan_id },
    data: {
      lending_amount: parent.lending_amount + params.amount,
      interest_amount: parent.interest_amount + totalInterestAdded,
      emi_amount: parent.emi_amount + params.emi
    }
  });

  // Add/update distribution (lines 245-246)
  await prisma.loanDistribution.upsert({
    where: {
      loan_id_borrower_id: {
        loan_id: params.parent_loan_id,
        borrower_id: params.borrower_id
      }
    },
    update: { amount: params.amount },
    create: {
      loan_id: params.parent_loan_id,
      borrower_id: params.borrower_id,
      amount: params.amount
    }
  });

  // Update EMI schedule (lines 248-259)
  const extraPrincipalPerEmi = params.amount / parent.tenure_value;
  const extraInterestPerEmi = totalInterestAdded / parent.tenure_value;

  for (const emi of parent.schedule) {
    const newEmiAmount = emi.emi_amount + params.emi;
    const newPrincipal = emi.principal_component + Number(extraPrincipalPerEmi.toFixed(2));
    const newInterest = emi.interest_component + Number(extraInterestPerEmi.toFixed(2));
    const newBalance = emi.balance_amount + params.emi;
    const newStatus = emi.status === 'Paid' ? 'Partial' : emi.status;

    await prisma.emiSchedule.update({
      where: { emi_id: emi.emi_id },
      data: {
        emi_amount: newEmiAmount,
        principal_component: newPrincipal,
        interest_component: newInterest,
        balance_amount: newBalance,
        status: newStatus
      }
    });
  }

  // Assign borrower to group (lines 261-264)
  const borrower = await prisma.borrower.findUnique({
    where: { borrower_id: params.borrower_id }
  });
  
  if (borrower && parent.group_id) {
    await prisma.borrower.update({
      where: { borrower_id: params.borrower_id },
      data: { group_id: parent.group_id }
    });
  }

  // Create upfront payment if needed (lines 266-280)
  if (upfrontAmount > 0) {
    const paymentId = uuidv4();
    const today = new Date().toISOString().split('T')[0];
    
    await prisma.payment.create({
      data: {
        payment_id: paymentId,
        loan_id: params.parent_loan_id,
        payment_date: today,
        amount_paid: upfrontAmount,
        payment_type: 'CATCHUP',
        collected_by: 'System',
        is_deleted: false,
        mode_splits: {
          create: [{ mode: 'Cash', amount: upfrontAmount }]
        }
      }
    });
  }

  await recalculateLoan(params.parent_loan_id);
  await logAudit(
    params.parent_loan_id, 
    'CATCHUP_MERGE', 
    `Participant ${borrower?.full_name || 'Unknown'} merged with ₹${upfrontAmount} upfront`
  );
}

// ============= SOFT DELETE (dataStore.ts lines 404-439) =============
export async function softDelete(entityType: string, id: string): Promise<void> {
  if (entityType === 'loan') {
    // Lines 414-418
    await prisma.loan.update({
      where: { loan_id: id },
      data: { loan_status: 'Deleted' }
    });
    await prisma.payment.updateMany({
      where: { loan_id: id },
      data: { is_deleted: true }
    });
  } else if (entityType === 'borrower') {
    // Lines 419-421
    await prisma.borrower.update({
      where: { borrower_id: id },
      data: { status: 'Deleted', group_id: null }
    });
  } else if (entityType === 'group') {
    // Lines 422-431
    await prisma.group.update({
      where: { group_id: id },
      data: { status: 'Deleted' }
    });
    // Unassign all borrowers from this group
    await prisma.borrower.updateMany({
      where: { group_id: id },
      data: { group_id: null }
    });

    // Delete all loans in group
    const groupLoans = await prisma.loan.findMany({
      where: { group_id: id }
    });
    
    for (const loan of groupLoans) {
      await prisma.loan.update({
        where: { loan_id: loan.loan_id },
        data: { loan_status: 'Deleted' }
      });
      await prisma.payment.updateMany({
        where: { loan_id: loan.loan_id },
        data: { is_deleted: true }
      });
    }
  } else if (entityType === 'town') {
    await prisma.town.update({
      where: { town_id: id },
      data: { status: 'Deleted' }
    });
  }

  await logAudit(id, `${entityType.toUpperCase()}_DELETE`, `Record marked as deleted in the ${entityType} registry`);
}

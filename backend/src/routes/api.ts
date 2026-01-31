/**
 * FinTrack API Routes
 * Each endpoint mirrors a dataStore method
 */

import { Router, Response } from 'express';
import prisma from '../prisma.js';
import { AuthRequest, authMiddleware } from '../middleware/auth.js';
import { v4 as uuidv4 } from 'uuid';
import {
  addPayment,
  updatePayment,
  deletePayment,
  addCatchupToLoan,
  softDelete,
  recalculateLoan,
  logAudit
} from '../services/dataStore.js';

const router = Router();

// All routes require authentication
router.use(authMiddleware);

// ============= GET ALL DATA (mirrors dataStore.get()) =============
router.get('/data', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const [towns, groups, loans, borrowers, payments, allocations, auditLogs] = await Promise.all([
      prisma.town.findMany({ orderBy: { created_date: 'desc' } }),
      prisma.group.findMany({ orderBy: { created_date: 'desc' } }),
      prisma.loan.findMany({
        include: {
          schedule: { orderBy: { emi_number: 'asc' } },
          distributions: true
        },
        orderBy: { created_date: 'desc' }
      }),
      prisma.borrower.findMany({ orderBy: { created_date: 'desc' } }),
      prisma.payment.findMany({
        include: { mode_splits: true },
        orderBy: { created_at: 'desc' }
      }),
      prisma.paymentAllocation.findMany(),
      prisma.auditLog.findMany({ orderBy: { timestamp: 'desc' }, take: 1000 })
    ]);

    // Transform loans to include distribution_ref as object
    const transformedLoans = loans.map(loan => {
      const distributionRef: Record<string, number> = {};
      loan.distributions.forEach(d => {
        distributionRef[d.borrower_id] = d.amount;
      });
      
      return {
        loan_id: loan.loan_id,
        parent_loan_id: loan.parent_loan_id,
        loan_type: loan.loan_type,
        borrower_id: loan.borrower_id,
        group_id: loan.group_id,
        lending_amount: loan.lending_amount,
        emi_amount: loan.emi_amount,
        tenure_value: loan.tenure_value,
        tenure_type: loan.tenure_type,
        interest_amount: loan.interest_amount,
        start_date: loan.start_date,
        end_date: loan.end_date,
        emi_count: loan.emi_count,
        loan_status: loan.loan_status,
        joining_week: loan.joining_week,
        upfront_paid: loan.upfront_paid,
        created_date: loan.created_date.toISOString(),
        schedule: loan.schedule.map(emi => ({
          emi_id: emi.emi_id,
          loan_id: emi.loan_id,
          emi_number: emi.emi_number,
          due_date: emi.due_date,
          emi_amount: emi.emi_amount,
          principal_component: emi.principal_component,
          interest_component: emi.interest_component,
          paid_principal: emi.paid_principal,
          paid_interest: emi.paid_interest,
          balance_amount: emi.balance_amount,
          status: emi.status,
          last_updated_at: emi.last_updated_at.toISOString()
        })),
        distribution_ref: distributionRef
      };
    });

    // Transform payments to match frontend format
    const transformedPayments = payments.map(p => ({
      payment_id: p.payment_id,
      loan_id: p.loan_id,
      payment_date: p.payment_date,
      amount_paid: p.amount_paid,
      payment_type: p.payment_type,
      mode_splits: p.mode_splits.map(s => ({ mode: s.mode, amount: s.amount })),
      collected_by: p.collected_by,
      notes: p.notes,
      is_deleted: p.is_deleted,
      created_at: p.created_at.toISOString()
    }));

    // Transform other entities
    const transformedTowns = towns.map(t => ({
      town_id: t.town_id,
      town_name: t.town_name,
      status: t.status,
      created_date: t.created_date.toISOString()
    }));

    const transformedGroups = groups.map(g => ({
      group_id: g.group_id,
      group_name: g.group_name,
      town_id: g.town_id,
      group_leader_id: g.group_leader_id,
      status: g.status,
      created_date: g.created_date.toISOString()
    }));

    const transformedBorrowers = borrowers.map(b => ({
      borrower_id: b.borrower_id,
      full_name: b.full_name,
      parent_name: b.parent_name,
      spouse_name: b.spouse_name,
      age: b.age,
      phone_number: b.phone_number,
      aadhaar_number: b.aadhaar_number,
      address: b.address,
      town_id: b.town_id,
      group_id: b.group_id,
      documents: b.documents,
      notes: b.notes,
      profile_photo: b.profile_photo,
      status: b.status,
      created_date: b.created_date.toISOString()
    }));

    const transformedAllocations = allocations.map(a => ({
      allocation_id: a.allocation_id,
      payment_id: a.payment_id,
      emi_id: a.emi_id,
      principal_allocated: a.principal_allocated,
      interest_allocated: a.interest_allocated
    }));

    const transformedAuditLogs = auditLogs.map(a => ({
      id: a.id,
      entity_id: a.entity_id,
      action: a.action,
      details: a.details,
      timestamp: a.timestamp.toISOString()
    }));

    res.json({
      towns: transformedTowns,
      groups: transformedGroups,
      loans: transformedLoans,
      borrowers: transformedBorrowers,
      payments: transformedPayments,
      allocations: transformedAllocations,
      auditLogs: transformedAuditLogs
    });
  } catch (error) {
    console.error('Get data error:', error);
    res.status(500).json({ error: 'Failed to fetch data' });
  }
});

// ============= TOWNS =============
router.post('/towns', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { name } = req.body;
    if (!name) {
      res.status(400).json({ error: 'Town name required' });
      return;
    }
    
    const townId = uuidv4();
    const town = await prisma.town.create({
      data: {
        town_id: townId,
        town_name: name
      }
    });
    
    await logAudit(townId, 'TOWN_ADD', `New region registered: ${name}`);
    res.status(201).json(town);
  } catch (error) {
    console.error('Add town error:', error);
    res.status(500).json({ error: 'Failed to add town' });
  }
});

// ============= BORROWERS =============
router.post('/borrowers', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const borrowerId = uuidv4();
    const borrower = await prisma.borrower.create({
      data: {
        borrower_id: borrowerId,
        full_name: req.body.full_name,
        parent_name: req.body.parent_name,
        spouse_name: req.body.spouse_name || null,
        age: req.body.age,
        phone_number: req.body.phone_number,
        aadhaar_number: req.body.aadhaar_number || '',
        address: req.body.address,
        town_id: req.body.town_id,
        group_id: req.body.group_id || null,
        documents: req.body.documents || [],
        notes: req.body.notes || null,
        profile_photo: req.body.profile_photo || null
      }
    });
    
    await logAudit(borrowerId, 'BORROWER_ADD', `Borrower ${req.body.full_name} registered into pool`);
    res.status(201).json(borrower);
  } catch (error) {
    console.error('Add borrower error:', error);
    res.status(500).json({ error: 'Failed to add borrower' });
  }
});

router.patch('/borrowers/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const oldBorrower = await prisma.borrower.findUnique({
      where: { borrower_id: req.params.id }
    });
    
    if (!oldBorrower) {
      res.status(404).json({ error: 'Borrower not found' });
      return;
    }

    const borrower = await prisma.borrower.update({
      where: { borrower_id: req.params.id },
      data: req.body
    });
    
    await logAudit(req.params.id, 'BORROWER_UPDATE', `Custodian profile updated for ${oldBorrower.full_name}`);
    res.json(borrower);
  } catch (error) {
    console.error('Update borrower error:', error);
    res.status(500).json({ error: 'Failed to update borrower' });
  }
});

// ============= GROUPS =============
router.post('/groups', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const groupId = uuidv4();
    const group = await prisma.group.create({
      data: {
        group_id: groupId,
        group_name: req.body.group_name,
        town_id: req.body.town_id,
        group_leader_id: req.body.group_leader_id
      }
    });

    // Assign leader to group (dataStore.ts lines 344-345)
    await prisma.borrower.update({
      where: { borrower_id: req.body.group_leader_id },
      data: { group_id: groupId }
    });

    await logAudit(groupId, 'GROUP_ADD', `Group hub '${req.body.group_name}' initiated`);
    res.status(201).json(group);
  } catch (error) {
    console.error('Add group error:', error);
    res.status(500).json({ error: 'Failed to add group' });
  }
});

// NEW: Update group (dataStore.ts lines 351-375)
router.patch('/groups/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const group = await prisma.group.findUnique({
      where: { group_id: req.params.id }
    });
    
    if (!group) {
      res.status(404).json({ error: 'Group not found' });
      return;
    }

    const oldName = group.group_name;
    const { group_name, group_leader_id } = req.body;

    // If leader is changing, assign new leader to group (lines 359-367)
    if (group_leader_id && group_leader_id !== group.group_leader_id) {
      await prisma.borrower.update({
        where: { borrower_id: group_leader_id },
        data: { group_id: req.params.id }
      });
    }

    const updated = await prisma.group.update({
      where: { group_id: req.params.id },
      data: {
        ...(group_name && { group_name }),
        ...(group_leader_id && { group_leader_id })
      }
    });

    await logAudit(req.params.id, 'GROUP_UPDATE', `Group '${oldName}' updated`);
    res.json(updated);
  } catch (error) {
    console.error('Update group error:', error);
    res.status(500).json({ error: 'Failed to update group' });
  }
});

router.post('/groups/:id/members', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { borrowerId } = req.body;
    const borrower = await prisma.borrower.update({
      where: { borrower_id: borrowerId },
      data: { group_id: req.params.id }
    });
    
    await logAudit(req.params.id, 'MEMBER_ADD', `Member ${borrower.full_name} assigned to group`);
    res.json({ success: true });
  } catch (error) {
    console.error('Add member error:', error);
    res.status(500).json({ error: 'Failed to add member' });
  }
});

router.delete('/groups/:groupId/members/:borrowerId', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const borrower = await prisma.borrower.update({
      where: { borrower_id: req.params.borrowerId },
      data: { group_id: null }
    });
    
    await logAudit(req.params.groupId, 'MEMBER_REMOVE', `Member ${borrower.full_name} detached from group`);
    res.json({ success: true });
  } catch (error) {
    console.error('Remove member error:', error);
    res.status(500).json({ error: 'Failed to remove member' });
  }
});

// ============= LOANS =============
router.post('/loans', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const loanId = req.body.loan_id || uuidv4();
    
    // Create loan with schedule
    const loan = await prisma.loan.create({
      data: {
        loan_id: loanId,
        parent_loan_id: req.body.parent_loan_id || null,
        loan_type: req.body.loan_type,
        borrower_id: req.body.borrower_id || null,
        group_id: req.body.group_id || null,
        lending_amount: req.body.lending_amount,
        emi_amount: req.body.emi_amount,
        tenure_value: req.body.tenure_value,
        tenure_type: req.body.tenure_type,
        interest_amount: req.body.interest_amount,
        start_date: req.body.start_date,
        end_date: req.body.end_date,
        emi_count: req.body.emi_count,
        loan_status: req.body.loan_status || 'Active',
        schedule: {
          create: req.body.schedule.map((emi: any) => ({
            emi_id: emi.emi_id || uuidv4(),
            emi_number: emi.emi_number,
            due_date: emi.due_date,
            emi_amount: emi.emi_amount,
            principal_component: emi.principal_component,
            interest_component: emi.interest_component,
            paid_principal: emi.paid_principal || 0,
            paid_interest: emi.paid_interest || 0,
            balance_amount: emi.balance_amount,
            status: emi.status || 'Pending'
          }))
        }
      },
      include: { schedule: true }
    });

    // Create distributions if group loan
    if (req.body.distribution_ref && Object.keys(req.body.distribution_ref).length > 0) {
      for (const [borrowerId, amount] of Object.entries(req.body.distribution_ref)) {
        await prisma.loanDistribution.create({
          data: {
            loan_id: loanId,
            borrower_id: borrowerId,
            amount: amount as number
          }
        });
      }
    }

    await logAudit(loanId, 'LOAN_CREATE', `Loan of ₹${req.body.lending_amount} (EMI: ₹${req.body.emi_amount}) deployed`);
    res.status(201).json(loan);
  } catch (error) {
    console.error('Add loan error:', error);
    res.status(500).json({ error: 'Failed to add loan' });
  }
});

router.post('/loans/:id/recalculate', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    await recalculateLoan(req.params.id);
    res.json({ success: true });
  } catch (error) {
    console.error('Recalculate error:', error);
    res.status(500).json({ error: 'Failed to recalculate loan' });
  }
});

// ============= PAYMENTS =============
router.post('/payments', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const paymentId = await addPayment(req.body);
    res.status(201).json({ success: true, payment_id: paymentId });
  } catch (error: any) {
    console.error('Add payment error:', error);
    res.status(400).json({ error: error.message || 'Failed to add payment' });
  }
});

router.patch('/payments/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    await updatePayment(req.params.id, req.body);
    res.json({ success: true });
  } catch (error: any) {
    console.error('Update payment error:', error);
    res.status(400).json({ error: error.message || 'Failed to update payment' });
  }
});

router.delete('/payments/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    await deletePayment(req.params.id);
    res.json({ success: true });
  } catch (error) {
    console.error('Delete payment error:', error);
    res.status(500).json({ error: 'Failed to delete payment' });
  }
});

// ============= CATCHUP =============
router.post('/catchup', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    await addCatchupToLoan(req.body);
    res.status(201).json({ success: true });
  } catch (error: any) {
    console.error('Catchup error:', error);
    res.status(400).json({ error: error.message || 'Failed to add catchup' });
  }
});

// ============= SOFT DELETE =============
router.delete('/:entityType/:id', async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { entityType, id } = req.params;
    
    if (!['town', 'group', 'loan', 'borrower'].includes(entityType)) {
      res.status(400).json({ error: 'Invalid entity type' });
      return;
    }
    
    await softDelete(entityType, id);
    res.json({ success: true });
  } catch (error) {
    console.error('Soft delete error:', error);
    res.status(500).json({ error: 'Failed to delete' });
  }
});

export default router;

import { Router, Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import prisma from '../prisma.js';
import { generateToken, AuthRequest, authMiddleware } from '../middleware/auth.js';
import { logAudit } from '../services/dataStore.js';

const router = Router();

// POST /api/auth/login
router.post('/login', async (req: Request, res: Response): Promise<void> => {
  try {
    const { username, password } = req.body;

    if (!username || !password) {
      res.status(400).json({ error: 'Username and password required' });
      return;
    }

    const user = await prisma.user.findUnique({
      where: { username }
    });

    if (!user) {
      await logAudit('SYSTEM', 'LOGIN_FAILURE', `Failed login attempt for username: ${username}`);
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }

    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) {
      await logAudit('SYSTEM', 'LOGIN_FAILURE', `Failed login attempt for username: ${username}`);
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }

    const token = generateToken(user.id);
    await logAudit('SYSTEM', 'LOGIN_SUCCESS', 'Administrator successfully logged into the system');

    res.json({ 
      token, 
      user: { id: user.id, username: user.username } 
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Login failed' });
  }
});

// POST /api/auth/logout
router.post('/logout', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
  await logAudit('SYSTEM', 'LOGOUT', 'Administrator logged out of the session');
  res.json({ message: 'Logged out successfully' });
});

// GET /api/auth/me
router.get('/me', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.userId },
      select: { id: true, username: true }
    });
    
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    
    res.json(user);
  } catch (error) {
    res.status(500).json({ error: 'Failed to get user' });
  }
});

// POST /api/auth/change-password
router.post('/change-password', authMiddleware, async (req: AuthRequest, res: Response): Promise<void> => {
  try {
    const { old_password, new_password } = req.body;

    if (!old_password || !new_password) {
      res.status(400).json({ error: 'Old and new password required' });
      return;
    }

    const user = await prisma.user.findUnique({ where: { id: req.userId } });
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const valid = await bcrypt.compare(old_password, user.password_hash);
    if (!valid) {
      await logAudit(user.id, 'PASSWORD_CHANGE_FAILURE', 'Attempted password change with incorrect current password');
      res.status(401).json({ error: 'Old password is incorrect' });
      return;
    }

    const hash = await bcrypt.hash(new_password, 12);
    await prisma.user.update({ where: { id: user.id }, data: { password_hash: hash } });

    await logAudit(user.id, 'PASSWORD_CHANGE', 'Administrator changed password');
    res.json({ success: true });
  } catch (error) {
    console.error('Change password error:', error);
    res.status(500).json({ error: 'Failed to change password' });
  }
});

export default router;

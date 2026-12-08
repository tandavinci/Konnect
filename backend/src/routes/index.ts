import { Router } from 'express';
import authRoutes from './auth.routes';
import raveRoutes from './rave.routes';
import jobRoutes from './job.routes';
import locationRoutes from './location.routes';
import profileRoutes from './profile.routes';
import chatRoutes from './chat.routes';
import craftsRoutes from './crafts.routes';
import uploadRoutes from './upload.routes';
import notificationRoutes from './notification.routes';
import crewCallRoutes from './crewcall.routes';
import teamRoutes from './team.routes';
import settingsRoutes from './settings.routes';
import interestsRoutes from './interests.routes';
import verificationRoutes from './verification.routes';
import followsRoutes from './follows.routes';
import postsRoutes from './posts.routes';

const router = Router();

router.use('/auth', authRoutes);
router.use('/raves', raveRoutes);
router.use('/jobs', jobRoutes);
router.use('/location', locationRoutes);
router.use('/profiles', profileRoutes);
router.use('/chat', chatRoutes);
router.use('/crafts', craftsRoutes);
router.use('/upload', uploadRoutes);
router.use('/notifications', notificationRoutes);
router.use('/crew-calls', crewCallRoutes);
router.use('/teams', teamRoutes);
router.use('/settings', settingsRoutes);
router.use('/interests', interestsRoutes);
router.use('/verification', verificationRoutes);
router.use('/follows', followsRoutes);
router.use('/posts', postsRoutes);

export default router;

import { Router } from 'express';

const router = Router();

router.get('/', (req, res) => {
  res.render('home', {
    title: 'Museum & Art Gallery Catalog'
  });
});

router.get('/about', (req, res) => {
  res.render('about', {
    title: 'About',
    studentName: 'Nursultan Maratov',
    studentId: '253161',
    variant: 'Museum and Art Gallery Catalog',
    domain: 'Exhibition Capacity & Time-Slot Scheduling'
  });
});

export default router;

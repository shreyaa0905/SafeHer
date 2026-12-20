const express=require('express');
const protect=require('../middleware/authMiddleware');
const {z,validate,personName,phone,idParam}=require('../middleware/validate');
const {addContact,getContacts,deleteContact}=require('../controllers/contactController');

module.exports=(limits)=>{
  const router=express.Router();
  router.use(protect);
  router.post('/add',limits.contacts,validate(z.object({name:personName,phone})),addContact);
  router.get('/',limits.general,getContacts);
  router.delete('/:id',limits.contacts,idParam,deleteContact);
  return router;
};

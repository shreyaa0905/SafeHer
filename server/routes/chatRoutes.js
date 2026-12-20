const express=require('express');
const protect=require('../middleware/authMiddleware');
const {z,validate,text,objectId,withCoords,idParam}=require('../middleware/validate');
const {HELP_TYPES}=require('../services/placesService');
const {chat,deleteConversation,getSafetyTips,findNearestHelp}=require('../controllers/chatController');

const message=z.object({message:text('Message',2000),conversationId:objectId.nullish()});
const tips=z.object({situation:text('Situation',200).default('walking alone at night')});
const help=withCoords({helpType:z.enum(Object.keys(HELP_TYPES),{error:'Unknown type of help'}).default('police station')});

module.exports=(limits)=>{
  const router=express.Router();
  router.use(protect);
  router.post('/message',limits.chat,validate(message),chat);
  router.delete('/:id',limits.general,idParam,deleteConversation);
  router.get('/tips',limits.chat,validate(tips,'query'),getSafetyTips);
  router.post('/findhelp',limits.places,validate(help),findNearestHelp);
  return router;
};

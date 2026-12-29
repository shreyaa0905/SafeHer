const express=require('express');
const protect=require('../middleware/authMiddleware');
const {z,validate,text,integer,withCoords,idParam}=require('../middleware/validate');
const {CATEGORIES}=require('../models/DangerReport');
const {
  createReport,getAllReports,getReportsByCategory,getNearbyReports,getAreaReports,
  upvoteReport,flagReport,deleteReport,getFeatures,analyzeReport
}=require('../controllers/dangerController');

const category=z.enum(CATEGORIES,{error:'Choose a valid category'});
const report=withCoords({
  category,
  description:text('Description',500),
  address:z.string('Address must be text').trim().max(200,'Address must be at most 200 characters').default(''),
  //the author saw the personal-data warning and wants to post anyway
  confirmPersonalData:z.boolean().optional(),
  //an AI suggestion from POST /analyze, returned with its signed token
  aiSuggestion:z.object({category,token:z.string().max(200)}).optional()
});
const analyze=z.object({description:text('Description',500,3)});
const coord=(label,max)=>z.coerce.number({error:`${label} must be a number`})
  .refine(n=>Number.isFinite(n)&&Math.abs(n)<=max,`${label} must be between -${max} and ${max}`);
const area=z.object({
  minLat:coord('minLat',90),maxLat:coord('maxLat',90),minLng:coord('minLng',180),maxLng:coord('maxLng',180)
}).refine(a=>a.minLat<=a.maxLat,'minLat must not be greater than maxLat');
const page=validate(z.object({
  page:integer('Page',1,10000).default(1),
  limit:integer('Limit',1,200).default(50)
}),'query');

module.exports=(limits)=>{
  const router=express.Router();
  router.use(protect);
  router.post('/report',limits.reports,validate(report),createReport);
  router.post('/analyze',limits.analyze,validate(analyze),analyzeReport);
  router.use(limits.general);
  router.get('/features',getFeatures);
  router.get('/area',validate(area,'query'),getAreaReports);
  router.post('/:id/flag',limits.flags,idParam,flagReport);
  router.get('/all',page,getAllReports);
  router.get('/category/:category',validate(z.object({category}),'params'),page,getReportsByCategory);
  router.get('/nearby',validate(withCoords({}),'query'),getNearbyReports);
  router.put('/upvote/:id',idParam,upvoteReport);
  router.delete('/:id',idParam,deleteReport);
  return router;
};

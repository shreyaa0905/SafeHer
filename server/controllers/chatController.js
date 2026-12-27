const ChatSession=require('../models/ChatSession');
const ApiError=require('../utils/ApiError');
const ai=require('../services/aiService');
const {findPlaces}=require('../services/placesService');
const {detectEmergency,EMERGENCY_REPLY}=require('../services/emergencyIntent');
const rag=require('../services/ragService');

const MAX_MESSAGES=20; //10 questions with their answers

//Chat with AI. Earlier messages come from our database, never from the request.
const chat=async(req,res)=>{
  const {message,conversationId}=req.valid.body;
  //someone who may be in danger gets the steps at once: no database lookup, no AI call
  if (detectEmergency(message).emergency) {
    return res.status(200).json({message:EMERGENCY_REPLY,emergency:true,conversationId:conversationId||null});
  }
  const session=conversationId?await ChatSession.findOne({_id:conversationId,user:req.userId}).lean():null;
  if (conversationId&&!session) {
    throw new ApiError(404,'CONVERSATION_NOT_FOUND','This conversation has expired. Please start a new one.');
  }
  //RAG_ENABLED: answer only from the knowledge base, with citations. Otherwise exactly as before.
  const useRag=rag.enabled();
  const result=useRag?await rag.answer(message,session?.messages):{message:await ai.ask(message,session?.messages)};
  const answer=result.message;
  const reply={role:'assistant',content:answer};
  if (useRag&&result.citations.length) reply.citations=result.citations;
  const messages=[{role:'user',content:message},reply];
  let id=session?._id;
  if (id) {
    await ChatSession.updateOne({_id:id,user:req.userId},{
      $push:{messages:{$each:messages,$slice:-MAX_MESSAGES}},$set:{updatedAt:new Date()}
    });
  } else {
    ({_id:id}=await ChatSession.create({user:req.userId,messages}));
  }
  const extra=useRag?{citations:result.citations,grounded:result.grounded}:{};
  res.status(200).json({message:answer,emergency:false,conversationId:id,...extra});
};

const deleteConversation=async(req,res)=>{
  await ChatSession.deleteOne({_id:req.valid.params.id,user:req.userId});
  res.json({message:'Conversation deleted'});
};

const getSafetyTips=async(req,res)=>{
  const {situation}=req.valid.query;
  const tips=await ai.ask(
    `Give me 5 quick safety tips for this situation: ${situation}. Keep each tip under 2 sentences. Format as a numbered list.`);
  res.status(200).json({situation,tips});
};

//real places from map data, with a map search as backup
const findNearestHelp=async(req,res)=>{
  const {latitude,longitude,helpType}=req.valid.body;
  const {places,available}=await findPlaces({latitude,longitude},helpType);
  res.status(200).json({
    helpType,
    places,
    available,
    advice:places.length
      ?'If you are in danger call 112 now, and stay in a busy, well lit place. Call ahead if you can: map data may be out of date.'
      :'No verified places found here. If you are in danger call 112 now. You can also search on the map.',
    mapSearchUrl:`https://www.google.com/maps/search/${encodeURIComponent(helpType)}/@${latitude},${longitude},14z`,
    emergencyNumbers:{police:'100',ambulance:'108',allInOne:'112',womenHelpline:'1091'}
  });
};

module.exports={chat,deleteConversation,getSafetyTips,findNearestHelp};

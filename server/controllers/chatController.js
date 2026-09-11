const {GoogleGenerativeAI}=require('@google/generative-ai');

const genAI=new GoogleGenerativeAI(process.env.GEMINI_API_KEY);

const SYSTEM_PROMPT=`You are SafeHer AI, a personal safety assistant for women in India.
Your job is to:
1. Answer safety related questions
2. Provide emergency advice
3. Help find nearest police stations,hospitals,or safe places
4. Suggest safe routes and precautions
5. Provide calming support in stressful situations

Always be calm,clear,concise and action oriented.

If someone is in immediate danger always tell them to:
1. Call 112 immediately
2. Trigger SOS in the app
3. Share location with trusted contacts

Important emergency numbers for India:
- Police: 100
- Ambulance: 108
- All in one: 112
- Women helpline: 1091

You are NOT a replacement for emergency services.`;

//Chat with AI
const chat=async (req,res)=>{
  try {
    const {message,conversationHistory}=req.body;

    if (!message) {
      return res.status(400).json({message:'Message is required'});
    }

    const model=genAI.getGenerativeModel({
      model:'gemini-3.6-flash',
      systemInstruction:SYSTEM_PROMPT
    });

    const history=(conversationHistory||[]).map(msg=>({
      role:msg.role==='assistant'?'model':'user',
      parts:[{text:msg.content}]
    }));

    const chatSession=model.startChat({history});
    const result=await chatSession.sendMessage(message);
    const assistantMessage=result.response.text();

    const updatedHistory=[
      ...(conversationHistory||[]),
      {role:'user',content:message},
      {role:'assistant',content:assistantMessage}
    ];

    res.status(200).json({
      message:assistantMessage,
      conversationHistory:updatedHistory
    });

  } catch (error) {
    console.log('CHAT ERROR:', error.message);
    res.status(500).json({message:'Server error',error:error.message});
  }
};

const getSafetyTips=async (req,res)=>{
  try {
    const {situation}=req.query;

    const model=genAI.getGenerativeModel({
      model:'gemini-3.6-flash',
      systemInstruction:SYSTEM_PROMPT
    });

    const result=await model.generateContent(
      `Give me 5 quick safety tips for this situation: ${situation||'walking alone at night'}. Keep each tip under 2 sentences. Format as a numbered list.`
    );

    res.status(200).json({
      situation:situation||'walking alone at night',
      tips:result.response.text()
    });

  } catch(error) {
    console.log('TIPS ERROR:', error.message);
    res.status(500).json({message:'Server error',error:error.message});
  }
};

const findNearestHelp=async (req,res)=>{
  try {
    const {latitude,longitude,helpType}=req.body;

    const model=genAI.getGenerativeModel({
      model:'gemini-3.6-flash',
      systemInstruction:SYSTEM_PROMPT
    });

    const result=await model.generateContent(
      `I am at coordinates ${latitude}, ${longitude} in India. I need to find the nearest ${helpType||'police station'}. Give me practical advice on what to do right now and how to get help quickly.`
    );

    res.status(200).json({
      helpType:helpType||'police station',
      advice:result.response.text(),
      emergencyNumbers:{
        police:'100',
        ambulance:'108',
        allInOne:'112',
        womenHelpline:'1091'
      }
    });

  } catch (error){
    console.log('HELP ERROR:', error.message);
    res.status(500).json({message:'Server error',error:error.message});
  }
};

module.exports={chat,getSafetyTips,findNearestHelp};
import axios from 'axios';

const API=axios.create({
  baseURL: `${process.env.REACT_APP_API_URL || 'http://localhost:5000'}/api`
});

//automatically attach token to every request
API.interceptors.request.use((req)=>{
  const token=localStorage.getItem('token');
  if (token){
    req.headers.Authorization=`Bearer ${token}`;
  }
  return req;
});

//AUTH
export const register=(data)=>API.post('/auth/register',data);
export const login=(data)=>API.post('/auth/login',data);
export const forgotPassword = (data) => API.post('/auth/forgot-password', data);
export const resetPassword = (data) => API.post('/auth/reset-password', data);

//CONTACTS
export const getContacts=()=>API.get('/contacts');
export const addContact=(data)=>API.post('/contacts/add',data);
export const deleteContact = (id)=>API.delete(`/contacts/${id}`);

//SOS
export const triggerSOS=(data)=>API.post('/sos/trigger',data);
export const cancelSOS=()=>API.post('/sos/cancel');
export const imSafe=()=>API.post('/sos/imsafe');
export const getSOSStatus=()=>API.get('/sos/status');

//DANGER MAP
export const createReport=(data)=>API.post('/danger/report',data);
export const getAllReports=()=>API.get('/danger/all');
export const getNearbyReports=(lat,lng)=>API.get(`/danger/nearby?latitude=${lat}&longitude=${lng}`);
export const upvoteReport=(id)=>API.put(`/danger/upvote/${id}`);
export const deleteReport=(id)=>API.delete(`/danger/${id}`);

//SAFE JOURNEY
export const startJourney=(data)=>API.post('/journey/start',data);
export const arrivedSafely=(data)=>API.post('/journey/arrived',data);
export const getJourneyStatus=()=>API.get('/journey/status');
export const cancelJourney=()=>API.post('/journey/cancel');

//FAKE CALL
export const initiateFakeCall=(data)=>API.post('/fakecall/initiate',data);

//CHAT
export const sendMessage=(data)=>API.post('/chat/message',data);
export const getSafetyTips=(situation)=>API.get(`/chat/tips?situation=${situation}`);
export const findNearestHelp=(data)=>API.post('/chat/findhelp',data);

//SETTINGS
export const getSettings=()=>API.get('/settings');
export const updateAlertNearby=(data)=>API.put('/settings/alertnearby',data);
//continuous loc
export const updateUserLocation = (data) => API.put('/auth/location', data);
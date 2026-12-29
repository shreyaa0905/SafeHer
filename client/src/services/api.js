import axios from 'axios';
import { readText, write } from '../utils/storage';

// Works whether or not the configured address ends in "/" or "/api".
export const SERVER_URL = (process.env.REACT_APP_API_URL || 'http://localhost:5000')
  .trim().replace(/\/+$/, '').replace(/\/api$/, '');

const API = axios.create({ baseURL: `${SERVER_URL}/api`, timeout: 20000 });

export const SESSION_EXPIRED = 'safeher:session-expired';

//automatically attach token to every request
export const attachToken = (req) => {
  const token = readText('token');
  if (token) req.headers.Authorization = `Bearer ${token}`;
  return req;
};

//an expired login is handled in one place. Wrong passwords and PINs use other codes.
export const handleError = (error) => {
  if (error.response?.status === 401 && error.response.data?.code === 'SESSION_INVALID') {
    const used = error.config?.headers?.Authorization;
    //ignore late answers that belong to a previous login
    if (!used || used === `Bearer ${readText('token')}`) window.dispatchEvent(new Event(SESSION_EXPIRED));
  }
  return Promise.reject(error);
};

API.interceptors.request.use(attachToken);
API.interceptors.response.use((res) => res, handleError);

export const errorMessage = (error, fallback) => {
  if (error?.response?.data?.message) return error.response.data.message;
  if (error?.isAxiosError && !error.response) return 'Could not reach SafeHer. Check your connection and try again.';
  return fallback;
};

// The free server sleeps when nobody uses it and takes up to about a minute to wake.
// A request sent meanwhile times out, cannot connect, or gets a 502/503/504 before the
// app is ready. Errors that the app itself sent on purpose (AI down, limits) are not this.
export const isWakingError = (error) => {
  if (!error?.isAxiosError) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  const status = error.response?.status;
  if (!status) return true;
  const code = error.response.data?.code;
  if (status === 503) return !code || code === 'SERVICE_UNAVAILABLE';
  return status === 502 || status === 504;
};

// Resolves true once /health says the server and its database are up, false after maxMs.
export const waitForServer = async ({ maxMs = 60000, everyMs = 3000 } = {}) => {
  const deadline = Date.now() + maxMs;
  while (Date.now() < deadline) {
    try {
      const { data } = await axios.get(`${SERVER_URL}/health`, { timeout: 10000 });
      if (data?.status === 'ok') return true;
    } catch {
      // still waking up
    }
    await new Promise((resolve) => setTimeout(resolve, Math.min(everyMs, Math.max(0, deadline - Date.now()))));
  }
  return false;
};

//AUTH
export const register=(data)=>API.post('/auth/register',data);
export const login=(data)=>API.post('/auth/login',data);
export const forgotPassword = (data) => API.post('/auth/forgot-password', data);
export const resetPassword = (data) => API.post('/auth/reset-password', data);

//CONTACTS
//a copy stays on this phone, so contacts can be texted directly if the server is unreachable
export const getContacts=async()=>{
  const res=await API.get('/contacts');
  write('contacts',(res.data.contacts||[]).map(({name,phone})=>({name,phone})));
  return res;
};
export const addContact=(data)=>API.post('/contacts/add',data);
export const deleteContact = (id)=>API.delete(`/contacts/${id}`);

//SOS
export const triggerSOS=(data)=>API.post('/sos/trigger',data);
export const cancelSOS=(data)=>API.post('/sos/cancel',data);
export const imSafe=(data)=>API.post('/sos/imsafe',data);
export const getSOSStatus=()=>API.get('/sos/status');
export const getSOSHistory=()=>API.get('/sos/history');

//DANGER MAP
export const createReport=(data)=>API.post('/danger/report',data);
export const getAllReports=(page=1,limit=200)=>API.get('/danger/all',{params:{page,limit}});
export const getNearbyReports=(latitude,longitude)=>API.get('/danger/nearby',{params:{latitude,longitude}});
export const upvoteReport=(id)=>API.put(`/danger/upvote/${id}`);
export const deleteReport=(id)=>API.delete(`/danger/${id}`);
export const flagReport=(id)=>API.post(`/danger/${id}/flag`);
export const getAreaReports=(bounds)=>API.get('/danger/area',{params:bounds});
export const getReportFeatures=()=>API.get('/danger/features');
export const analyzeReport=(description)=>API.post('/danger/analyze',{description});

//SAFE JOURNEY
export const startJourney=(data)=>API.post('/journey/start',data);
export const arrivedSafely=(data)=>API.post('/journey/arrived',data);
export const getJourneyStatus=()=>API.get('/journey/status');
export const cancelJourney=(data)=>API.post('/journey/cancel',data);

//FAKE CALL (the call itself runs on the phone)
export const initiateFakeCall=(data)=>API.post('/fakecall/initiate',data);

//CHAT
export const sendMessage=(data)=>API.post('/chat/message',data,{timeout:35000});
export const getSafetyTips=(situation)=>API.get('/chat/tips',{params:{situation},timeout:35000});
export const findNearestHelp=(data)=>API.post('/chat/findhelp',data);

//SETTINGS
export const getSettings=()=>API.get('/settings');
export const updateAlertNearby=(data)=>API.put('/settings/alertnearby',data);
export const updateSafetyPin=(data)=>API.put('/settings/pin',data);
//saved as "last known location" for emergencies
export const updateUserLocation = (data) => API.put('/auth/location', data);

import React,{createContext,useState,useContext,useEffect,useCallback,useMemo} from 'react';
import {SESSION_EXPIRED} from '../services/api';
import {readJSON,readText,write,remove} from '../utils/storage';

const AuthContext=createContext();

//both parts are needed; a damaged entry counts as signed out
const readSession=()=>{
  const user=readJSON('user');
  const token=readText('token');
  if (user&&typeof user==='object'&&token) return {user,token};
  remove('user','token');
  return {user:null,token:null};
};

export const AuthProvider=({children})=>{
  const [session,setSession]=useState(readSession);
  const [sessionExpired,setSessionExpired]=useState(false);

  const loginUser=useCallback((user,token)=>{
    write('user',user);
    write('token',token);
    setSessionExpired(false);
    setSession({user,token});
  },[]);

  const logoutUser=useCallback(()=>{
    remove('user','token','contacts');
    setSessionExpired(false);
    setSession({user:null,token:null});
  },[]);

  useEffect(()=>{
    const expire=()=>{
      //contacts stay on the phone for the emergency fallback
      remove('user','token');
      setSessionExpired(true);
      setSession({user:null,token:null});
    };
    //signing in or out in another tab
    const sync=(e)=>{ if (e.key==='token'||e.key===null) setSession(readSession()); };
    window.addEventListener(SESSION_EXPIRED,expire);
    window.addEventListener('storage',sync);
    return ()=>{
      window.removeEventListener(SESSION_EXPIRED,expire);
      window.removeEventListener('storage',sync);
    };
  },[]);

  const value=useMemo(
    ()=>({...session,loading:false,sessionExpired,loginUser,logoutUser}),
    [session,sessionExpired,loginUser,logoutUser]
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth=()=>useContext(AuthContext);

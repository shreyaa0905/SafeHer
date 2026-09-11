import React,{createContext,useState,useContext,useEffect} from 'react';

const AuthContext=createContext();

export const AuthProvider=({children})=>{
  const [user,setUser]=useState(null);
  const [token,setToken]=useState(localStorage.getItem('token'));
  const [loading,setLoading]=useState(true);

  useEffect(() => {
    const savedUser=localStorage.getItem('user');
    const savedToken=localStorage.getItem('token');
    if (savedUser && savedToken) {
      setUser(JSON.parse(savedUser));
      setToken(savedToken);
    }
    setLoading(false);
  },[]);

  const loginUser=(userData,userToken)=>{
    setUser(userData);
    setToken(userToken);
    localStorage.setItem('user',JSON.stringify(userData));
    localStorage.setItem('token',userToken);
  };

  const logoutUser=()=>{
    setUser(null);
    setToken(null);
    localStorage.removeItem('user');
    localStorage.removeItem('token');
  };

  return (
    <AuthContext.Provider value={{user,token,loading,loginUser,logoutUser}}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth=()=>useContext(AuthContext);
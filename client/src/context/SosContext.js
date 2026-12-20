import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { triggerSOS, cancelSOS, imSafe, getSOSStatus, getContacts, errorMessage } from '../services/api';
import { getPosition } from '../utils/geolocation';
import { readJSON } from '../utils/storage';
import { useAuth } from './AuthContext';

const SosContext = createContext();

const COUNTDOWN_SECONDS = 5;
const MAX_TRIES = 4;
const RETRY_DELAY = 3000;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Lives above the router pages, so neither navigation nor an expired login can
// silently drop a countdown or hide a failed SOS.
export const SosProvider = ({ children }) => {
  const { token, sessionExpired } = useAuth();
  const [countdown, setCountdown] = useState(null);
  const [sending, setSending] = useState(false);
  const [sos, setSos] = useState({ active: false });
  // { text, emergency }: emergency means nobody may have been alerted.
  const [problem, setProblem] = useState(null);
  const [coords, setCoords] = useState(null);
  const [contactCount, setContactCount] = useState(null); // null: not known

  const timer = useRef(null);
  const busy = useRef(false);
  const position = useRef(null);

  const locate = useCallback(() => {
    position.current = getPosition({ timeout: 30000 }).then((found) => {
      if (found) setCoords(found);
      return found;
    });
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await getSOSStatus();
      if (!busy.current) setSos(res.data.sos || { active: Boolean(res.data.sosActive) });
    } catch (error) {
      console.warn('Could not read the SOS status', error.message);
    }
  }, []);

  // One attempt. Returns true when there is a final answer, false to try again.
  const attempt = useCallback(async (location) => {
    try {
      const { data } = await triggerSOS(location || {});
      setSos(data.sos);
      setProblem(data.code === 'PARTIALLY_SENT' ? { text: data.message, emergency: true } : null);
      return true;
    } catch (error) {
      const data = error.response?.data;
      const status = error.response?.status;
      if (data?.sos) {
        setSos(data.sos);
        setProblem({ text: data.message, emergency: true });
        return true;
      }
      if (status === 401) {
        setProblem({ text: 'You were signed out, so the SOS was NOT sent. Call 112 or text your contacts now.', emergency: true });
        return true;
      }
      if (status === 429) {
        setProblem({ text: data?.message, emergency: true });
        return true;
      }
      setProblem({ text: 'We cannot confirm that your SOS was sent. Call 112 or text your contacts now.', emergency: true });
      return false;
    }
  }, []);

  const send = useCallback(async () => {
    if (busy.current) return; // one SOS at a time, however often the button is pressed
    busy.current = true;
    setSending(true);
    setProblem(null);
    try {
      if (!position.current) locate();
      const pending = position.current;
      // Location has been loading since the countdown began. Do not wait long for it.
      const location = await Promise.race([pending, pause(2000).then(() => null)]);
      let done = false;
      for (let i = 0; i < MAX_TRIES && !done; i += 1) {
        if (i) await pause(RETRY_DELAY);
        done = await attempt(location || await Promise.race([pending, null]));
      }
      if (done && !location) {
        // Location arrived late: the server messages the contacts again, with it.
        pending.then((late) => (late && !busy.current ? attempt(late) : null));
      }
    } finally {
      position.current = null;
      busy.current = false;
      setSending(false);
    }
  }, [attempt, locate]);

  const stopCountdown = useCallback(() => {
    clearInterval(timer.current);
    timer.current = null;
    setCountdown(null);
  }, []);

  const start = useCallback(() => {
    if (timer.current || busy.current) return;
    locate();
    // A fixed end time stays correct when the phone slows timers down.
    const endsAt = Date.now() + COUNTDOWN_SECONDS * 1000;
    setProblem(null);
    setCountdown(COUNTDOWN_SECONDS);
    timer.current = setInterval(() => {
      const left = Math.ceil((endsAt - Date.now()) / 1000);
      if (left > 0) {
        setCountdown(left);
        return;
      }
      stopCountdown();
      send();
    }, 200);
  }, [locate, send, stopCountdown]);

  // Used by the "Send again" and "Try again" buttons: no new countdown.
  const resend = useCallback(() => {
    if (busy.current || timer.current) return;
    locate();
    send();
  }, [locate, send]);

  // Throws, so the PIN form can show what went wrong.
  const finish = useCallback(async (kind, secret) => {
    try {
      const res = await (kind === 'safe' ? imSafe : cancelSOS)({ secret });
      setSos({ active: false });
      setProblem(null);
      return res.data.message;
    } catch (error) {
      if (error.response?.data?.code === 'NO_ACTIVE_SOS') {
        setProblem(null);
        await refresh();
        return 'This SOS has already ended.';
      }
      throw new Error(errorMessage(error, 'Could not update the SOS. Please try again.'));
    }
  }, [refresh]);

  useEffect(() => {
    if (!token) return undefined;
    refresh();
    setContactCount(readJSON('contacts', null)?.length ?? null);
    getContacts().then((res) => setContactCount(res.data.contacts?.length ?? null))
      .catch((error) => console.warn('Could not refresh contacts', error.message));
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [token, refresh]);

  // Signing out on purpose clears everything. An expired session does not.
  useEffect(() => {
    if (token || sessionExpired) return;
    stopCountdown();
    setSos({ active: false });
    setProblem(null);
    setCoords(null);
    setContactCount(null);
  }, [token, sessionExpired, stopCountdown]);

  useEffect(() => () => clearInterval(timer.current), []);

  const value = useMemo(() => ({
    countdown, sending, sos, problem, coords, contactCount, setContactCount, start, stopCountdown, resend, finish, refresh,
    dismissProblem: () => setProblem(null)
  }), [countdown, sending, sos, problem, coords, contactCount, start, stopCountdown, resend, finish, refresh]);

  return <SosContext.Provider value={value}>{children}</SosContext.Provider>;
};

export const useSos = () => useContext(SosContext);

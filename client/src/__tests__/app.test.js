import React from 'react';
import { render, screen, act, fireEvent } from '@testing-library/react';
import App from '../App';
import { AuthProvider } from '../context/AuthContext';
import * as api from '../services/api';

jest.mock('../pages/DangerMap', () => () => <p>map page</p>);
jest.mock('socket.io-client', () => ({ io: () => ({ on: jest.fn(), disconnect: jest.fn() }) }));
jest.mock('../services/api', () => {
  const actual = jest.requireActual('../services/api');
  const mocked = {};
  Object.keys(actual).forEach((key) => { mocked[key] = actual[key]; });
  ['triggerSOS', 'cancelSOS', 'imSafe', 'getSOSStatus', 'getSOSHistory', 'getContacts', 'deleteContact', 'updateUserLocation', 'getSettings', 'updateSafetyPin',
    'startJourney', 'arrivedSafely', 'getJourneyStatus', 'cancelJourney', 'sendMessage', 'findNearestHelp', 'forgotPassword', 'login', 'waitForServer']
    .forEach((key) => { mocked[key] = jest.fn(); });
  return mocked;
});

const summary = { active: true, type: 'sos', contactsTotal: 2, contactsAlerted: 2, contactsPending: 0 };
const answer = (status, data) => Object.assign(new Error('http'), { isAxiosError: true, response: { status, data } });
const offline = () => Object.assign(new Error('Network Error'), { isAxiosError: true });
const locate = (fn) => { navigator.geolocation = { getCurrentPosition: fn }; };
const open = async (path = '/') => {
  window.history.pushState({}, '', path);
  render(<AuthProvider><App /></AuthProvider>);
  await act(async () => { await Promise.resolve(); });
};
const wait = (ms) => act(async () => { jest.advanceTimersByTime(ms); });
// Small steps let promises settle between timers
const pass = async (ms) => { for (let t = 0; t < ms; t += 250) await wait(250); };
const click = (text) => fireEvent.click(screen.getByText(text));

beforeEach(() => {
  jest.useFakeTimers();
  jest.spyOn(console, 'warn').mockImplementation(() => {});
  localStorage.clear();
  localStorage.setItem('user', '{"name":"Asha Rao","email":"a@b.c"}');
  localStorage.setItem('token', 't1');
  localStorage.setItem('contacts', '[{"name":"Mum","phone":"+919876543210"}]');
  Object.values(api).forEach((fn) => { if (jest.isMockFunction(fn)) fn.mockReset().mockResolvedValue({ data: {} }); });
  api.getSOSStatus.mockResolvedValue({ data: { sosActive: false, sos: { active: false } } });
  api.getContacts.mockResolvedValue({ data: { contacts: [] } });
  api.getJourneyStatus.mockResolvedValue({ data: { journey: { active: false } } });
  api.getSOSHistory.mockResolvedValue({ data: { incidents: [] } });
  api.getSettings.mockResolvedValue({ data: { settings: { alertNearby: false, hasSafetyPin: false } } });
  api.triggerSOS.mockResolvedValue({ data: { code: 'SENT', sos: summary } });
  locate((ok) => ok({ coords: { latitude: 28.6, longitude: 77.2 } }));
});
afterEach(() => { jest.useRealTimers(); delete navigator.geolocation; });

test('SOS counts down, sends once with the location, and shows who was reached', async () => {
  await open();
  click('SOS');
  await pass(3000);
  expect(api.triggerSOS).not.toHaveBeenCalled();
  await pass(3000);
  expect(api.triggerSOS).toHaveBeenCalledTimes(1);
  expect(api.triggerSOS).toHaveBeenCalledWith({ latitude: 28.6, longitude: 77.2 });
  expect(screen.getByText('SOS Active')).toBeInTheDocument();
  expect(screen.getAllByText(/Alert sent to 2 of 2/).length).toBeGreaterThan(0);
});

test('cancelling the countdown sends nothing', async () => {
  await open();
  click('SOS');
  await pass(2000);
  click('Cancel');
  await pass(8000);
  expect(api.triggerSOS).not.toHaveBeenCalled();
});

test('leaving the page does not cancel the countdown', async () => {
  await open();
  click('SOS');
  await pass(1000);
  click('AI Chat');
  expect(screen.getByText(/Sending SOS in/)).toBeInTheDocument();
  await pass(6000);
  expect(api.triggerSOS).toHaveBeenCalledTimes(1);
});

test('no answer from geolocation: sends without it, then again when it arrives', async () => {
  let deliver;
  await open();
  locate((ok) => { deliver = ok; });
  click('SOS');
  await pass(8000);
  expect(api.triggerSOS.mock.calls).toEqual([[{}]]);
  await act(async () => deliver({ coords: { latitude: 1, longitude: 2 } }));
  await pass(500);
  expect(api.triggerSOS.mock.calls[1]).toEqual([{ latitude: 1, longitude: 2 }]);
});

test('permission denied still sends, and never invents 0,0', async () => {
  locate((ok, fail) => fail({ code: 1 }));
  await open();
  click('SOS');
  await pass(8000);
  expect(api.triggerSOS.mock.calls).toEqual([[{}]]);
});

test('server unreachable: visible warning, 112 and text links at once, retries, then Try again', async () => {
  api.triggerSOS.mockRejectedValue(offline());
  await open();
  click('SOS');
  await pass(5500);
  expect(screen.getByRole('alert')).toHaveTextContent(/cannot confirm that your SOS was sent/);
  expect(screen.getByText(/Call 112 now/)).toHaveAttribute('href', 'tel:112');
  expect(screen.getByText(/Text Mum/)).toBeInTheDocument();
  await pass(12000);
  expect(api.triggerSOS).toHaveBeenCalledTimes(4);
  expect(screen.queryByText('SOS Active')).toBeNull();
  api.triggerSOS.mockResolvedValue({ data: { code: 'SENT', sos: summary } });
  click('SOS');
  await pass(6000);
  expect(screen.getByText('SOS Active')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).toBeNull();
});

test('nobody could be messaged: says so instead of reporting success', async () => {
  api.triggerSOS.mockRejectedValue(answer(502, { code: 'ALERT_FAILED', message: 'None of your contacts could be messaged. Call 112 now.', sos: { ...summary, contactsAlerted: 0 } }));
  await open();
  click('SOS');
  await pass(6000);
  expect(api.triggerSOS).toHaveBeenCalledTimes(1);
  expect(screen.getByRole('alert')).toHaveTextContent('None of your contacts could be messaged');
  expect(screen.getAllByText(/Alert sent to 0 of 2/).length).toBeGreaterThan(0);
});

test('session expires during an SOS: the warning stays visible on the login page', async () => {
  api.triggerSOS.mockImplementation(async () => {
    window.dispatchEvent(new Event(api.SESSION_EXPIRED));
    throw answer(401, { code: 'SESSION_INVALID' });
  });
  await open();
  click('SOS');
  await pass(6000);
  expect(screen.getByText('Welcome back')).toBeInTheDocument();
  expect(screen.getByText(/SOS was NOT sent/)).toBeInTheDocument();
  expect(screen.getByText(/Text Mum/)).toBeInTheDocument();
});

test('an active SOS survives a reload, and ending it needs the PIN', async () => {
  api.getSOSStatus.mockResolvedValue({ data: { sosActive: true, sos: summary } });
  await open();
  click("I'm Safe");
  expect(api.imSafe).not.toHaveBeenCalled();
  api.imSafe.mockRejectedValueOnce(answer(403, { code: 'INVALID_PIN', message: 'Incorrect PIN or password' }));
  const enter = async (value) => {
    fireEvent.change(screen.getByLabelText('PIN or password'), { target: { value } });
    await act(async () => click("I'm Safe"));
  };
  await enter('0000');
  expect(screen.getByText('Incorrect PIN or password')).toBeInTheDocument();
  expect(screen.getByText('SOS Active')).toBeInTheDocument();
  api.imSafe.mockResolvedValueOnce({ data: { message: 'Marked as safe.' } });
  await enter('1234');
  expect(api.imSafe).toHaveBeenLastCalledWith({ secret: '1234' });
  expect(screen.getByText('Marked as safe.')).toBeInTheDocument();
  expect(screen.queryByText('SOS Active')).toBeNull();
});

test('SafeJourney sends the ETA as a number and needs a PIN to cancel', async () => {
  const soon = (m) => new Date(Date.now() + m * 60000).toISOString();
  api.startJourney.mockResolvedValue({ data: { journey: { active: true, status: 'active', destination: 'Home', eta: soon(30), escalateAt: soon(35) } } });
  await open('/journey');
  fireEvent.change(screen.getByLabelText('Destination'), { target: { value: 'Home' } });
  fireEvent.change(screen.getByLabelText('ETA (minutes)'), { target: { value: '30' } });
  fireEvent.change(screen.getByLabelText('Safety PIN (4 digits)'), { target: { value: '1a234' } });
  await act(async () => click('Start Journey'));
  expect(api.startJourney).toHaveBeenCalledWith({ destination: 'Home', etaMinutes: 30, safePin: '1234' });
  expect(screen.getByText(/30m 0s|29m 5\ds/)).toBeInTheDocument();
  click('Cancel Journey');
  expect(api.cancelJourney).not.toHaveBeenCalled();
  expect(screen.getByLabelText('PIN or password')).toBeInTheDocument();
});

test('chat keeps the conversation id, renders HTML as text, and shows real places', async () => {
  api.sendMessage.mockResolvedValue({ data: { message: '<img src=x onerror=alert(1)> **Stay calm**', conversationId: 'c1' } });
  await open('/chatbot');
  await act(async () => click('What should I do in an emergency?'));
  expect(screen.getByText('Stay calm').tagName).toBe('STRONG');
  expect(screen.queryByRole('img')).toBeNull();
  expect(screen.getByText(/<img src=x/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'More' } });
  fireEvent.keyDown(screen.getByLabelText('Message'), { key: 'Enter' });
  await pass(250);
  expect(api.sendMessage).toHaveBeenLastCalledWith({ message: 'More', conversationId: 'c1' });
});

test('nearby help asks the places service, not the AI', async () => {
  api.findNearestHelp.mockResolvedValue({ data: { advice: 'Call 112', mapSearchUrl: 'https://maps.example', places: [{ name: 'City PS', distanceKm: 1.2, latitude: 1, longitude: 2, directionsUrl: 'https://d.example' }] } });
  await open('/chatbot');
  await act(async () => click('Find nearby police stations'));
  expect(screen.getByText('City PS')).toBeInTheDocument();
  expect(api.sendMessage).not.toHaveBeenCalled();
});

test('fake call works offline, rings after the delay and can be cancelled', async () => {
  await open('/fakecall');
  click('Initiate Fake Call');
  await pass(2000);
  click('Cancel');
  await pass(6000);
  expect(screen.queryByText('Incoming call')).toBeNull();
  click('Initiate Fake Call');
  await pass(5500);
  expect(screen.getByText('Incoming call')).toBeInTheDocument();
  fireEvent.click(screen.getByLabelText('Answer'));
  expect(screen.getByText('On a call')).toBeInTheDocument();
});

test('signed-out visitors are sent to login; unknown pages are handled', async () => {
  localStorage.clear();
  await open('/contacts');
  expect(screen.getByText('Welcome back')).toBeInTheDocument();
});

test('unknown address shows a not found page', async () => {
  await open('/nope');
  expect(screen.getByText('Page not found')).toBeInTheDocument();
});

test('home does not claim all is set while contacts are unknown or missing', async () => {
  localStorage.removeItem('contacts');
  api.getContacts.mockRejectedValue(offline());
  await open();
  expect(screen.queryByText("You're all set")).toBeNull();
  expect(screen.getByText(/Could not check your trusted contacts/)).toBeInTheDocument();
});

test('home names contacts whose alert bounced and offers to text them', async () => {
  api.getSOSStatus.mockResolvedValue({ data: { sosActive: true, sos: { ...summary, contactsAlerted: 1, contactsDelivered: 1, contactsFailed: 1, contacts: [{ name: 'Mum', status: 'failed' }, { name: 'Dad', status: 'submitted' }] } } });
  await open();
  expect(screen.getAllByText(/Delivery confirmed for 1\. Not reached: Mum\./).length).toBeGreaterThan(0);
  expect(screen.getByText(/Text Mum/)).toBeInTheDocument();
});

test('SafeJourney never shows an empty start form when the status is unknown', async () => {
  api.getJourneyStatus.mockRejectedValueOnce(offline());
  await open('/journey');
  expect(screen.queryByText('Start Journey')).toBeNull();
  await act(async () => click('Try again'));
  expect(screen.getByText('Start Journey')).toBeInTheDocument();
});

test('removing a contact asks first', async () => {
  api.getContacts.mockResolvedValue({ data: { contacts: [{ _id: 'c1', name: 'Mum', phone: '+919876543210' }] } });
  const ask = jest.spyOn(window, 'confirm').mockReturnValue(false);
  await open('/contacts');
  fireEvent.click(screen.getByLabelText('Remove Mum'));
  expect(api.deleteContact).not.toHaveBeenCalled();
  ask.mockReturnValue(true);
  fireEvent.click(screen.getByLabelText('Remove Mum'));
  await pass(250);
  expect(api.deleteContact).toHaveBeenCalledWith('c1');
});

test('a brief connection problem during a journey disappears by itself', async () => {
  const soon = (m) => new Date(Date.now() + m * 60000).toISOString();
  const journey = { active: true, status: 'active', destination: 'Home', eta: soon(30), escalateAt: soon(35) };
  api.getJourneyStatus.mockResolvedValueOnce({ data: { journey } }).mockRejectedValueOnce(offline()).mockResolvedValue({ data: { journey } });
  await open('/journey');
  await pass(30500);
  expect(screen.getByRole('alert')).toHaveTextContent(/Could not reach/);
  expect(screen.getByText('Journey in progress')).toBeInTheDocument();
  await pass(30000);
  expect(screen.queryByRole('alert')).toBeNull();
});

test('Settings PIN form: clear labels, errors stay under the button until the form is edited', async () => {
  api.updateSafetyPin.mockRejectedValueOnce(answer(403, { code: 'INVALID_PIN', message: 'Incorrect login password. Enter the password you sign in with, not the new PIN.' }));
  await open('/settings');
  expect(screen.getByText(/No PIN set yet/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('New 4-digit safety PIN'), { target: { value: '1234' } });
  fireEvent.change(screen.getByLabelText('Your login password (not the PIN)'), { target: { value: '1234' } });
  await act(async () => click('Set PIN'));
  expect(api.updateSafetyPin).toHaveBeenCalledWith({ pin: '1234', password: '1234' });
  const error = screen.getByRole('alert');
  expect(error).toHaveTextContent(/not the new PIN/);
  // Placed right after the button, not at the top of the page
  expect(screen.getByText('Set PIN').compareDocumentPosition(error) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getAllByText(/not the new PIN/)).toHaveLength(1);
  await pass(15000);
  expect(screen.getByRole('alert')).toHaveTextContent(/not the new PIN/);
  expect(screen.getByText(/No PIN set yet/)).toBeInTheDocument();
  fireEvent.change(screen.getByLabelText('Your login password (not the PIN)'), { target: { value: 'secret12' } });
  expect(screen.queryByRole('alert')).toBeNull();
  api.updateSafetyPin.mockResolvedValueOnce({ data: { hasSafetyPin: true } });
  await act(async () => click('Set PIN'));
  expect(screen.getByText(/Safety PIN saved/)).toBeInTheDocument();
  expect(screen.getByText(/Your PIN is set/)).toBeInTheDocument();
  await pass(15000);
  expect(screen.getByText(/Safety PIN saved/)).toBeInTheDocument();
});

test('the Cancel SOS prompt says to use the login password when no PIN is set', async () => {
  api.getSOSStatus.mockResolvedValue({ data: { sosActive: true, sos: summary } });
  await open();
  await act(async () => click('Cancel SOS'));
  expect(screen.getByText(/You have not set a safety PIN yet\. Enter your login password\./)).toBeInTheDocument();
});

test('the I\'m safe prompt asks for the PIN when one is set', async () => {
  api.getSOSStatus.mockResolvedValue({ data: { sosActive: true, sos: summary } });
  api.getSettings.mockResolvedValue({ data: { settings: { alertNearby: false, hasSafetyPin: true } } });
  await open();
  await act(async () => click("I'm Safe"));
  expect(screen.getByText(/Enter your safety PIN or login password/)).toBeInTheDocument();
  expect(screen.queryByText(/You have not set a safety PIN/)).toBeNull();
});

const say = async (text) => {
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: text } });
  fireEvent.keyDown(screen.getByLabelText('Message'), { key: 'Enter' });
  await act(async () => { await Promise.resolve(); });
};
const timedOut = () => Object.assign(new Error('timeout of 35000ms exceeded'), { isAxiosError: true, code: 'ECONNABORTED' });

test('a message from someone in danger shows Call 112 and SOS at once, before any answer', async () => {
  let answer;
  api.sendMessage.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
  await open('/chatbot');
  await say('koi mera peecha kar raha hai');
  const banner = screen.getByRole('alert');
  expect(banner).toHaveTextContent('In danger right now?');
  expect(screen.getByText('Call 112')).toHaveAttribute('href', 'tel:112');
  expect(screen.getByText('Open SOS')).toHaveAttribute('href', '/');
  await act(async () => answer({ data: { message: 'If you are in danger right now: **Call 112**', emergency: true, conversationId: null } }));
  expect(screen.getAllByText('Call 112').length).toBeGreaterThan(1);
});

test('the danger banner also shows offline, and nothing waits for a server', async () => {
  Object.defineProperty(navigator, 'onLine', { value: false, configurable: true });
  try {
    api.sendMessage.mockRejectedValue(offline());
    await open('/chatbot');
    await say('help me please');
    expect(screen.getByText('In danger right now?')).toBeInTheDocument();
    expect(screen.getByText(/Could not reach SafeHer/)).toBeInTheDocument();
    expect(api.waitForServer).not.toHaveBeenCalled();
    expect(api.sendMessage).toHaveBeenCalledTimes(1);
  } finally {
    delete navigator.onLine;
  }
});

test('a knowledge-base answer lists its sources as safe links', async () => {
  api.sendMessage.mockResolvedValue({ data: {
    message: 'Call the Women Helpline 181 [S1].', emergency: false, conversationId: 'c1', grounded: true,
    citations: [
      { id: 'S1', title: 'Women Helpline 181 (WHL)', url: 'https://missionshakti.wcd.gov.in/', publisher: 'Ministry of Women and Child Development' },
      { id: 'S2', title: 'Bad link', url: ['javascript', 'alert(1)'].join(':'), publisher: '' }
    ]
  } });
  await open('/chatbot');
  await say('What does the women helpline do?');
  expect(screen.getByText('Call the Women Helpline 181 [S1].')).toBeInTheDocument();
  const sources = screen.getByRole('list', { name: 'Sources' });
  const link = screen.getByRole('link', { name: 'Women Helpline 181 (WHL)' });
  expect(sources).toContainElement(link);
  expect(link).toHaveAttribute('href', 'https://missionshakti.wcd.gov.in/');
  expect(link).toHaveAttribute('target', '_blank');
  expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  expect(screen.getByText('Bad link')).toBeInTheDocument();
  expect(screen.queryByRole('link', { name: 'Bad link' })).toBeNull();
});

test('answers without citations show no sources box', async () => {
  api.sendMessage.mockResolvedValue({ data: { message: "I couldn't find this in SafeHer's verified sources.", emergency: false, conversationId: 'c1', grounded: false, citations: [] } });
  await open('/chatbot');
  await say('What is the capital of France?');
  expect(screen.getByText(/couldn't find this/)).toBeInTheDocument();
  expect(screen.queryByText('Sources')).toBeNull();
});

test('ordinary questions show no danger banner', async () => {
  api.sendMessage.mockResolvedValue({ data: { message: 'Sit near the driver.', emergency: false, conversationId: 'c1' } });
  await open('/chatbot');
  await say('What should I do if someone follows me on a bus?');
  expect(screen.getByText('Sit near the driver.')).toBeInTheDocument();
  expect(screen.queryByText('In danger right now?')).toBeNull();
});

test('a sleeping server: shows "Waking up the server…", waits, and retries once', async () => {
  let ready;
  api.waitForServer.mockReturnValue(new Promise((resolve) => { ready = resolve; }));
  api.sendMessage.mockRejectedValueOnce(timedOut()).mockResolvedValueOnce({ data: { message: 'Good morning.', conversationId: 'c2' } });
  await open('/chatbot');
  await say('How do I stay safe on a night bus?');
  expect(screen.getByText('Waking up the server…')).toBeInTheDocument();
  expect(api.sendMessage).toHaveBeenCalledTimes(1);
  await act(async () => ready(true));
  expect(api.sendMessage).toHaveBeenCalledTimes(2);
  expect(screen.getByText('Good morning.')).toBeInTheDocument();
  expect(screen.queryByText('Waking up the server…')).toBeNull();
  expect(screen.queryByText(/trouble responding/)).toBeNull();
});

test('after one retry the error is shown; AI errors are never retried', async () => {
  api.waitForServer.mockResolvedValue(true);
  api.sendMessage.mockRejectedValue(timedOut());
  await open('/chatbot');
  await say('How do I stay safe on a night bus?');
  expect(api.sendMessage).toHaveBeenCalledTimes(2);
  expect(screen.getByText(/Could not reach SafeHer/)).toBeInTheDocument();

  api.sendMessage.mockReset().mockRejectedValue(answer(503, { code: 'AI_UNAVAILABLE', message: 'The AI assistant is unavailable right now. In an emergency call 112.' }));
  api.waitForServer.mockClear();
  await say('And on a train?');
  expect(api.sendMessage).toHaveBeenCalledTimes(1);
  expect(api.waitForServer).not.toHaveBeenCalled();
  expect(screen.getByText(/assistant is unavailable/)).toBeInTheDocument();
});

test('while the database is still connecting after a wake-up, the message is retried', async () => {
  api.waitForServer.mockResolvedValue(true);
  api.sendMessage.mockRejectedValueOnce(answer(503, { code: 'SERVICE_UNAVAILABLE', message: 'Service temporarily unavailable.' }))
    .mockResolvedValueOnce({ data: { message: 'Hello again.', conversationId: 'c3' } });
  await open('/chatbot');
  await say('How do I stay safe on a night bus?');
  expect(screen.getByText('Hello again.')).toBeInTheDocument();
  expect(api.sendMessage).toHaveBeenCalledTimes(2);
});

import React from 'react';
import { render, screen, act } from '@testing-library/react';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { handleError, attachToken, SERVER_URL, errorMessage } from '../services/api';
import { getPosition } from '../utils/geolocation';
import SafeMarkdown from '../components/SafeMarkdown';
import EmergencyFallback from '../components/EmergencyFallback';

const Who = () => {
  const { user, token, sessionExpired } = useAuth();
  return <p>{`${user?.name}|${token}|${sessionExpired}`}</p>;
};
const signIn = () => {
  localStorage.setItem('user', '{"name":"Asha"}');
  localStorage.setItem('token', 't1');
};
beforeEach(() => localStorage.clear());

test('damaged stored data signs out instead of crashing', () => {
  localStorage.setItem('user', '{broken');
  localStorage.setItem('token', 't1');
  render(<AuthProvider><Who /></AuthProvider>);
  expect(screen.getByText('undefined|null|false')).toBeInTheDocument();
  expect(localStorage.getItem('token')).toBeNull();
});

test('an expired session signs out everywhere; a wrong password or PIN does not', async () => {
  signIn();
  localStorage.setItem('contacts', '[]');
  render(<AuthProvider><Who /></AuthProvider>);
  const fail = (status, code, auth = 'Bearer t1') => act(() =>
    handleError({ response: { status, data: { code } }, config: { headers: { Authorization: auth } } }).catch(() => {}));
  await fail(401, 'INVALID_CREDENTIALS');
  await fail(403, 'INVALID_PIN');
  await fail(401, 'SESSION_INVALID', 'Bearer previous-login');
  expect(screen.getByText('Asha|t1|false')).toBeInTheDocument();
  await fail(401, 'SESSION_INVALID');
  expect(screen.getByText('undefined|null|true')).toBeInTheDocument();
  expect(localStorage.getItem('contacts')).toBe('[]');
});

test('requests carry the token; messages are readable', () => {
  expect(attachToken({ headers: {} }).headers.Authorization).toBeUndefined();
  signIn();
  expect(attachToken({ headers: {} }).headers.Authorization).toBe('Bearer t1');
  expect(SERVER_URL).not.toMatch(/\/(api)?$/);
  expect(errorMessage({ response: { data: { message: 'From server' } } }, 'x')).toBe('From server');
  expect(errorMessage({ isAxiosError: true }, 'x')).toMatch(/Could not reach/);
});

test('assistant text is formatted, and HTML in it is never executed', () => {
  const text = '### Tips\n**Call** *now*\n- one\n<img src=x onerror="alert(1)"><script>alert(2)</script>\n**<b onclick=x>hi</b>**';
  const { container } = render(<SafeMarkdown text={text} />);
  // Checks the real DOM on purpose: no element may come from the answer's HTML
  // eslint-disable-next-line testing-library/no-container, testing-library/no-node-access
  expect(container.querySelector('img, script, b, [onerror], [onclick]')).toBeNull();
  expect(container).toHaveTextContent('<script>alert(2)</script>');
  expect(screen.getByText('Call').tagName).toBe('STRONG');
  expect(screen.getByText('now').tagName).toBe('EM');
});

describe('geolocation', () => {
  afterEach(() => { delete navigator.geolocation; jest.useRealTimers(); });
  const install = (getCurrentPosition) => { navigator.geolocation = { getCurrentPosition }; };

  test('gives null when missing, denied, or never answered', async () => {
    expect(await getPosition()).toBeNull();
    install((ok, fail) => fail({ code: 1 }));
    expect(await getPosition()).toBeNull();
    jest.useFakeTimers();
    install(() => {});
    const waiting = getPosition({ timeout: 5000 });
    jest.advanceTimersByTime(6001);
    expect(await waiting).toBeNull();
  });

  test('returns coordinates', async () => {
    install((ok) => ok({ coords: { latitude: 1, longitude: 2, accuracy: 5 } }));
    expect(await getPosition()).toEqual({ latitude: 1, longitude: 2 });
  });
});

test('offline fallback offers 112 and a text to each stored contact', () => {
  localStorage.setItem('contacts', JSON.stringify([{ name: 'Mum', phone: '+919876543210' }, null]));
  render(<EmergencyFallback coords={{ latitude: 28.6, longitude: 77.2 }} />);
  expect(screen.getByText(/Call 112/)).toHaveAttribute('href', 'tel:112');
  const href = screen.getByText(/Text Mum/).getAttribute('href');
  expect(href).toMatch(/^sms:\+919876543210\?/);
  expect(decodeURIComponent(href)).toContain('q=28.6,77.2');
});

import '@testing-library/jest-dom';
import { TextEncoder, TextDecoder } from 'util';

// Missing from the test browser, needed by React Router
Object.assign(global, { TextEncoder, TextDecoder });
window.HTMLElement.prototype.scrollIntoView = () => {};

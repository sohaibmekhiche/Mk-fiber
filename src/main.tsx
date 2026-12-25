import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register PWA Service Worker for Android & iOS standalone installability + asset precaching
try {
  registerSW({ immediate: true });
} catch {
  // Non-blocking fallback if service worker registration is unsupported in preview
}

// Prevent iOS & Mobile Safari from zooming like a webpage (Locks native app feel)
if (typeof window !== 'undefined') {
  try {
    document.addEventListener('gesturestart', (e: Event) => {
      try { if (e.cancelable) e.preventDefault(); } catch {}
    }, { passive: false });

    document.addEventListener('gesturechange', (e: Event) => {
      try { if (e.cancelable) e.preventDefault(); } catch {}
    }, { passive: false });

    document.addEventListener('gestureend', (e: Event) => {
      try { if (e.cancelable) e.preventDefault(); } catch {}
    }, { passive: false });

    document.addEventListener('touchstart', (e: TouchEvent) => {
      try {
        if (e.touches && e.touches.length > 1 && e.cancelable) {
          e.preventDefault();
        }
      } catch {}
    }, { passive: false });
  } catch (err) {
    console.warn('Gesture setup warning:', err);
  }
}

createRoot(document.getElementById('root')!).render(<App />);

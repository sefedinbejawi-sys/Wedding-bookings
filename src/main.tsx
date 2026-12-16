import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {initBgTheme} from './utils/theme';

initBgTheme();

createRoot(document.getElementById('root')!).render(<App />);

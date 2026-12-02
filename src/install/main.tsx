import { createRoot } from 'react-dom/client';
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import './install.css';
import { InstallPage } from './InstallPage';

createRoot(document.getElementById('root')!).render(<InstallPage />);

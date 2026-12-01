/**
 * Standalone web version of the toolkit, for organisations that block bookmarklets.
 * Same React app, running as a normal web page: data comes in by pasting from
 * ServiceNow, notes go out via copy, hardware forms are downloaded as PDF.
 */
import { createRoot } from 'react-dom/client';
import '@fontsource/poppins/400.css';
import '@fontsource/poppins/500.css';
import '@fontsource/poppins/600.css';
import '@fontsource/poppins/700.css';
import '../toolkit/toolkit.css';
import { setStandalone } from '../toolkit/env';
import { useStore, TAB_IDS, type TabId } from '../toolkit/state/store';
import { App } from '../toolkit/ui/App';

setStandalone(true);
document.body.style.margin = '0';
// ?section=hardware opens a section directly (handy as a separate favorite).
const section = new URLSearchParams(location.search).get('section');
if (section && TAB_IDS.includes(section as TabId)) useStore.getState().setTab(section as TabId);

createRoot(document.getElementById('root')!).render(<App />);

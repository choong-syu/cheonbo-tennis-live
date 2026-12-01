import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { StoreProvider } from './lib/store';
import App from './App';
import { DndProvider } from './lib/dnd';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <StoreProvider>
      <DndProvider>
        <App />
      </DndProvider>
    </StoreProvider>
  </StrictMode>,
);

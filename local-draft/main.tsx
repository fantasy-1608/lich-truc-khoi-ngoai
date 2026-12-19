import React from 'react';
import ReactDOM from 'react-dom/client';
import ErrorBoundary from '../components/common/ErrorBoundary';
import LocalDraftApp from './LocalDraftApp';
import '../index.css';
import '../roster-studio.css';
import './local-draft.css';

// A separate entry: never imports App, useAppController or automatic remote saves.
const root = document.getElementById('root');
if (!root) throw new Error('Không tìm thấy màn hình local.');
ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <ErrorBoundary>
      <LocalDraftApp />
    </ErrorBoundary>
  </React.StrictMode>,
);

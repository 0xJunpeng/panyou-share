import React from 'react'
import ReactDOM from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { StoreProvider } from './store'
import App from './App'
import './index.css'

// 注册本地 Phosphor 图标数据（完全离线）
import { addCollection } from 'iconify-icon'
import phData from '@iconify-json/ph/icons.json'
addCollection(phData)

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <BrowserRouter>
      <StoreProvider>
        <App />
      </StoreProvider>
    </BrowserRouter>
  </React.StrictMode>
)

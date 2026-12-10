import type { RouteRecord } from 'vite-react-ssg'
import { Layout } from './components/layout/Layout'

export const routes: RouteRecord[] = [
  {
    path: '/pos',
    lazy: () => import('./pages/PosTerminal'),
  },
  {
    path: '/accounting',
    lazy: () => import('./pages/AccountingSuite'),
  },
  {
    path: '/',
    element: <Layout />,
    entry: 'src/components/layout/Layout.tsx',
    children: [
      {
        index: true,
        lazy: () => import('./pages/Home'),
      },
      {
        path: 'stocklist',
        lazy: () => import('./pages/Stocklist'),
      },
      {
        path: 'shop/:categoryId',
        lazy: () => import('./pages/ShopCategory'),
      },
      {
        path: 'visit',
        lazy: () => import('./pages/Visit'),
      },
      {
        path: 'about',
        lazy: () => import('./pages/About'),
      },
    ],
  },
]

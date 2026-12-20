import { createRouter, createWebHashHistory, RouteRecordInfo } from 'vue-router'
import * as Peer from 'model/Peer'
import { useViewerStore } from 'store/viewer'
import { Auth } from 'ui/Auth/Auth'
import { ConvoPane } from 'ui/messenger/ConvoPane/ConvoPane'
import { Messenger } from 'ui/messenger/Messenger/Messenger'
import { NoConvo } from 'ui/messenger/NoConvo/NoConvo'

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    {
      path: '/',
      component: Messenger,
      beforeEnter() {
        const viewer = useViewerStore()
        if (viewer.id === 0) {
          return { path: '/auth' }
        }
      },
      children: [
        {
          name: 'NoConvo',
          path: '/',
          component: NoConvo
        },
        {
          name: 'Convo',
          path: '/convo/:peerId',
          component: ConvoPane
        }
      ]
    },
    {
      name: 'Auth',
      path: '/auth',
      component: Auth,
      beforeEnter() {
        const viewer = useViewerStore()
        if (viewer.id !== 0) {
          return { path: '/' }
        }
      }
    }
  ]
})

// Vue Router represents routes without params using an empty object type
// eslint-disable-next-line @typescript-eslint/no-generated-empty-object-type
type NoParams = Record<never, never>

interface RouteNamedMap {
  NoConvo: RouteRecordInfo<
    'NoConvo',
    '/',
    NoParams,
    NoParams
  >
  Convo: RouteRecordInfo<
    'Convo',
    '/convo/:peerId',
    { peerId: Peer.Id },
    { peerId: string }
  >
  Auth: RouteRecordInfo<
    'Auth',
    '/auth',
    NoParams,
    NoParams
  >
}

declare module 'vue-router' {
  interface TypesConfig {
    RouteNamedMap: RouteNamedMap
  }
}

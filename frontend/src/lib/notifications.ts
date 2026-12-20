import { api } from './api.ts'

export type Notification = {
  id: string
  type: string
  message: string
  /** The page to open when it is clicked, like "/donor". */
  link: string
  createdAt: string
}

export type Notifications = {
  /** How many there are in all (the list shows the newest 20). */
  unread: number
  notifications: Notification[]
}

export const getNotifications = () => api<Notifications>('/api/notifications')

/** Reading a notification removes it. */
export const readNotification = (id: string) =>
  api<void>(`/api/notifications/${id}/read`, { method: 'POST' })

export const readAllNotifications = () =>
  api<void>('/api/notifications/read-all', { method: 'POST' })

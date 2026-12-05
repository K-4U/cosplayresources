import type {AppModule} from '../types'
import CommentsDashboardCard from './components/CommentsDashboardCard.vue'
import CommunityGuestCard from './components/CommunityGuestCard.vue'
import CommentsProfileSection from './components/CommentsProfileSection.vue'
import {COMMENT_FEEDBACK_TARGET} from './feedback'
import commentNotifications from './notifications'

/** The Comments module key (CASL subject, `targetModule` of its reports). */
export const COMMENTS_MODULE_KEY = 'Comment' as const

export const CommentModule = {
  key: COMMENTS_MODULE_KEY,
  slug: 'comments',
  icon: 'mdi:comment-outline',
    groupActions: {
        Unauthenticated: ['read'],
        User: ['create', 'update:own', 'delete:own', 'report'],
        Moderator: ['update', 'delete'],
    },
  enabled: () => true,
  frontPageComponent: CommentsDashboardCard,
  guestFrontPageComponent: CommunityGuestCard,
  profileComponent: CommentsProfileSection,
  feedbackTarget: COMMENT_FEEDBACK_TARGET,
  notifications: commentNotifications,
} satisfies AppModule

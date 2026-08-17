import type { UserRole } from '@food/contracts/roles'

export interface AuthenticatedUser {
  id: string
  email: string
  role: UserRole
}

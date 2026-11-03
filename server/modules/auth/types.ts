export type Role = 'admin' | 'manager' | 'staff';

export interface SafeUser {
  id: string;
  email: string;
  displayName: string;
  role: Role;
}

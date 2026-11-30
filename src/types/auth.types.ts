/** Must equal the backend USER_ROLES (checked by the cross-repo contract test). */
export type UserRole = 'SUPER_ADMIN' | 'FOUNDER' | 'HR' | 'EMPLOYEE';

/** Canonical user as returned by login, /auth/me and user management. */
export interface User {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  empCode?: string;
  status: 'active' | 'inactive';
  /** True while the password is one an admin set; the user must replace it before using the app. */
  mustChangePassword?: boolean;
  createdAt?: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

/** Returned instead of a session when the sign-in needs the emailed code as a second step. */
export interface LoginCodeChallenge {
  otpRequired: true;
  challengeId: string;
  /** The email address, masked (s*****r@lifekrafts.com). */
  sentTo: string;
  expiresInSeconds: number;
}

export interface CreateUserInput {
  email: string;
  name?: string;
  password: string;
  role: 'SUPER_ADMIN' | 'FOUNDER' | 'HR' | 'EMPLOYEE';
  empCode?: string;
}

export interface AuthContextType {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  /** Resolves with null once signed in, or with the code request when the server wants the emailed code too. */
  login: (identifier: string, pass: string) => Promise<LoginCodeChallenge | null>;
  /** Second step: the emailed code finishes the sign-in. */
  verifyLoginCode: (challengeId: string, code: string) => Promise<void>;
  resendLoginCode: (challengeId: string) => Promise<LoginCodeChallenge>;
  logout: () => Promise<void>;
  /** Stores the fresh session returned by a successful password change. */
  completePasswordChange: (data: AuthResponse) => void;
  isSuperAdmin: boolean;
  isFounder: boolean;
  isHr: boolean;
  isEmployee: boolean;
}

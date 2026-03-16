export interface Product {
  id: string;
  name: string;
  sku: string;
  categoryId: string;
  price: number;
  quantity: number;
  minStock?: number;
  description?: string;
  picture?: string;
  brand?: string;
  code?: string;
  manufacturing?: string;
  authorUid: string;
  createdAt: any;
  updatedAt: any;
}

export interface Category {
  id: string;
  name: string;
  description?: string;
  authorUid: string;
}

export interface Transaction {
  id: string;
  productId: string;
  type: 'IN' | 'OUT';
  quantity: number;
  reason?: string;
  date: any;
  authorUid: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  displayName?: string;
  role: 'admin' | 'staff';
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string;
    email?: string | null;
    emailVerified?: boolean;
    isAnonymous?: boolean;
    tenantId?: string | null;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

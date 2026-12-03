export interface Category {
  id: number;
  code: string;
  name: string;
  parentId?: number | null;
  isActive: boolean;
  requireResolutionImage?: boolean;
  updatedAt?: string;
}
export interface CategoryInput {
  code: string;
  name: string;
  parentId?: number | null;
  requireResolutionImage?: boolean;
}
export type CategoryUpdate = Partial<Pick<Category, 'name' | 'isActive' | 'parentId' | 'requireResolutionImage'>>;

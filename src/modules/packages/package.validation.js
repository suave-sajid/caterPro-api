import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Must be a valid ID.');
const name = z.string().trim().min(2).max(120);
const description = z.string().trim().min(10).max(5000);
const imageUrl = z.string().url().max(2048).refine((value) => (
  ['http:', 'https:'].includes(new URL(value).protocol)
), 'Image URLs must use HTTP or HTTPS.');

export const packageIdParamsSchema = z.object({
  id: objectId,
}).strict();

export const menuItemParamsSchema = z.object({
  id: objectId,
  menuItemId: objectId,
}).strict();

export const menuItemSchema = z.object({
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().min(1).max(1000),
  foodCategory: z.string().trim().min(2).max(80),
  image: imageUrl.optional(),
}).strict();

const packageFields = {
  name,
  description,
  additionalInformation: z.string().trim().max(5000),
  categoryId: objectId,
  pricePerPerson: z.number().finite().positive(),
  minimumGuestCount: z.number().int().min(1).max(100000),
  images: z.array(imageUrl).max(20),
  menuItems: z.array(menuItemSchema).max(100),
  status: z.enum(['draft', 'published']),
};

export const createPackageSchema = z.object({
  ...packageFields,
  images: packageFields.images.default([]),
  menuItems: packageFields.menuItems.default([]),
  additionalInformation: packageFields.additionalInformation.default(''),
  status: packageFields.status.default('draft'),
}).strict();

export const updatePackageSchema = z.object(packageFields)
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Provide at least one field to update.',
  });

export const createMenuItemSchema = menuItemSchema;

export const updateMenuItemSchema = menuItemSchema.partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'Provide at least one field to update.',
  });

const listFields = {
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  search: z.string().trim().min(1).max(100).optional(),
  categoryId: objectId.optional(),
  minPrice: z.coerce.number().finite().min(0).optional(),
  maxPrice: z.coerce.number().finite().min(0).optional(),
  sort: z.enum(['price_asc', 'price_desc', 'newest']).default('price_asc'),
};

export const publicPackageQuerySchema = z.object(listFields)
  .strict()
  .refine(
    ({ minPrice, maxPrice }) => minPrice === undefined
      || maxPrice === undefined
      || minPrice <= maxPrice,
    {
      path: ['maxPrice'],
      message: 'maxPrice must be greater than or equal to minPrice.',
    },
  );

export const managerPackageQuerySchema = z.object({
  ...listFields,
  status: z.enum(['draft', 'published', 'archived']).optional(),
}).strict().refine(
  ({ minPrice, maxPrice }) => minPrice === undefined
    || maxPrice === undefined
    || minPrice <= maxPrice,
  {
    path: ['maxPrice'],
    message: 'maxPrice must be greater than or equal to minPrice.',
  },
);

export const adminPackageQuerySchema = managerPackageQuerySchema;

export const packageVisibilitySchema = z.object({
  status: z.enum(['draft', 'published']),
}).strict();

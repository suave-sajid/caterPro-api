import { z } from 'zod';

const httpImageUrl = z.string()
  .url()
  .max(2048)
  .refine((value) => {
    const protocol = new URL(value).protocol;
    return protocol === 'http:' || protocol === 'https:';
  }, 'Image must use HTTP or HTTPS.');
const base64Image = z.string()
  .max(900_000)
  .regex(/^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/i);
const profileImage = z.union([httpImageUrl, base64Image]).nullable();
const contactNumber = z.string()
  .trim()
  .min(7)
  .max(32)
  .regex(/^\+?[0-9][0-9\s().-]{5,24}$/, 'Enter a valid contact number.')
  .refine((value) => {
    const digitCount = value.replace(/\D/g, '').length;
    return digitCount >= 7 && digitCount <= 15;
  }, 'Contact number must contain 7 to 15 digits.');

export const managerProfilePatchSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  image: profileImage.optional(),
  businessName: z.string().trim().min(2).max(120).optional(),
  businessDescription: z.string().trim().max(2000).optional(),
  businessContactNumber: contactNumber.optional(),
  businessAddress: z.string().trim().min(2).max(500).optional(),
  businessImage: profileImage.optional(),
}).strict()
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one profile field must be provided.',
  })
  .refine((value) => {
    const businessFields = [
      'businessName',
      'businessDescription',
      'businessContactNumber',
      'businessAddress',
    ];
    const isUpdatingBusinessInformation = businessFields.some(
      (field) => Object.hasOwn(value, field),
    );
    if (!isUpdatingBusinessInformation) return true;

    return Boolean(
      value.businessName
      && value.businessContactNumber
      && value.businessAddress,
    );
  }, {
    path: ['businessName'],
    message: 'Business name, contact number, and address are required when updating business information.',
  });

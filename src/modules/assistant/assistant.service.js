import { z } from 'zod';
import categoryRepository from '../categories/category.repository.js';
import packageRepository from '../packages/package.repository.js';
import AppError from '../../utils/AppError.js';
import generateGeminiResponse from './gemini.provider.js';

const assistantResponseSchema = z.object({
  reply: z.string().trim().min(1).max(1200),
  recommendedPackageIds: z.array(z.string().trim().min(1).max(100)).max(3),
  menuSuggestions: z.array(z.object({
    packageId: z.string().trim().min(1).max(100),
    menuItemIds: z.array(z.string().trim().min(1).max(100)).max(8),
  }).strict()).max(3),
}).strict();

const platformFacts = [
  'Customers sign in with a customer account to request a booking.',
  'A booking request must use a published package, a future event date, and at least the package minimum guest count.',
  'The package price is per person; the booking total is calculated as the stored price per person multiplied by the guest count.',
  'New booking requests are pending until the catering manager confirms or rejects them.',
  'Payment becomes due after the event is completed. Customers pay through the platform payment checkout in BDT.',
  'CaterPro lets customers browse catering packages and menus, request bookings, and follow booking and event progress.',
  'The available platform data does not confirm event-date availability, cancellation fees, or refund terms.',
].join(' ');

function packageId(cateringPackage) {
  return String(cateringPackage._id ?? cateringPackage.id);
}

function menuItemId(menuItem) {
  return String(menuItem._id ?? menuItem.id);
}

function invalidModelResponse() {
  return new AppError(
    'CaterPro Assistant returned an invalid response. Please try again.',
    502,
    'ASSISTANT_INVALID_RESPONSE',
  );
}

export function createAssistantService({
  packages = packageRepository,
  categories = categoryRepository,
  generateResponse = generateGeminiResponse,
} = {}) {
  return {
    async chat({ messages, eventDetails }) {
      const activeCategories = await categories.findActive();
      const categoryNames = new Map(
        activeCategories.map((category) => [
          String(category._id ?? category.id),
          category.name,
        ]),
      );
      const catalogPackages = await packages.listAssistantCandidates({
        activeCategoryIds: [...categoryNames.keys()],
        guestCount: eventDetails.guestCount,
        budget: eventDetails.budget,
      });
      const catalog = catalogPackages.map((cateringPackage) => ({
        id: packageId(cateringPackage),
        name: cateringPackage.name,
        description: cateringPackage.description.slice(0, 500),
        additionalInformation: (cateringPackage.additionalInformation || '').slice(0, 250),
        category: categoryNames.get(String(cateringPackage.categoryId)) || 'Catering',
        pricePerPerson: cateringPackage.pricePerPerson,
        minimumGuestCount: cateringPackage.minimumGuestCount,
        menuItems: (cateringPackage.menuItems || []).slice(0, 20).map((item) => ({
          id: menuItemId(item),
          name: item.name,
          foodCategory: item.foodCategory,
        })),
      }));

      const generated = await generateResponse({
        messages,
        eventDetails,
        catalog,
        platformFacts,
      });
      const parsed = assistantResponseSchema.safeParse(generated);
      if (!parsed.success) throw invalidModelResponse();

      if (/\p{N}/u.test(parsed.data.reply)) {
        throw invalidModelResponse();
      }

      const packagesById = new Map(
        catalogPackages.map((cateringPackage) => [packageId(cateringPackage), cateringPackage]),
      );
      const menuSuggestions = new Map(
        parsed.data.menuSuggestions.map((suggestion) => [
          suggestion.packageId,
          suggestion.menuItemIds,
        ]),
      );
      const seen = new Set();
      const recommendations = parsed.data.recommendedPackageIds
        .filter((id) => packagesById.has(id) && !seen.has(id) && seen.add(id))
        .map((id) => {
          const cateringPackage = packagesById.get(id);
          const allowedMenuItemIds = new Set(
            (cateringPackage.menuItems || [])
              .slice(0, 20)
              .map(menuItemId),
          );
          const menuItems = (menuSuggestions.get(id) || [])
            .filter((itemId) => allowedMenuItemIds.has(itemId))
            .map((itemId) => {
              const item = cateringPackage.menuItems.find(
                (menuItem) => menuItemId(menuItem) === itemId,
              );
              return {
                id: itemId,
                name: item.name,
                foodCategory: item.foodCategory,
              };
            });
          const guestCount = eventDetails.guestCount;

          return {
            id,
            name: cateringPackage.name,
            description: cateringPackage.description,
            pricePerPerson: cateringPackage.pricePerPerson,
            minimumGuestCount: cateringPackage.minimumGuestCount,
            estimatedTotal: guestCount === undefined
              ? null
              : cateringPackage.pricePerPerson * guestCount,
            menuItems,
          };
        });

      return {
        reply: parsed.data.reply,
        recommendations,
      };
    },
  };
}

export default createAssistantService();

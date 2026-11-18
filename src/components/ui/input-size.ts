/**
 * Height, radius and text of each field size, shared by every control that sits in a
 * row of inputs (`PhoneInput`, `DocumentField`) so they line up. `lg` is the big field
 * of the sign-in screens: 44px and a 10px radius, 48px and 12px on a phone.
 */
export const INPUT_SIZE = {
  sm: 'h-8 py-1',
  md: 'h-10 py-2',
  lg: 'h-11 py-2 font-medium rounded-[10px] max-md:h-12 max-md:rounded-xl max-md:text-base',
} as const
export type InputSize = keyof typeof INPUT_SIZE

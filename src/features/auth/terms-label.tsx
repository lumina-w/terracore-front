import { TextAction } from '@/components/ui/text-action'

const TERMS_URL = 'https://terracoreapp.co/terminos/'
const PRIVACY_URL = 'https://terracoreapp.co/privacidad/'

/**
 * Label of the acceptance checkbox, wherever it is asked: the email signup, the step before a
 * Google account is created and the screen an account without an acceptance gets when it comes
 * in. The backend records the version of the two documents it names
 * (`TERMS_ACCEPTANCE_DOCUMENTS` in `terracore-back`): change them together.
 */
export const TermsLabel = () => (
  <>
    Acepto los{' '}
    <TextAction href={TERMS_URL} onClick={(e) => e.stopPropagation()}>
      Términos
    </TextAction>{' '}
    y la{' '}
    <TextAction href={PRIVACY_URL} onClick={(e) => e.stopPropagation()}>
      Política de privacidad
    </TextAction>
  </>
)

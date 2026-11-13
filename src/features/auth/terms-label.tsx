const TERMS_LINK = 'font-semibold text-primary underline-offset-2 hover:underline'

/**
 * Label of the acceptance checkbox, wherever it is asked: the email signup, the step before a
 * Google account is created and the screen an account without an acceptance gets when it comes
 * in. The backend records the version of the three documents it names
 * (`TERMS_ACCEPTANCE_DOCUMENTS` in `terracore-back`): change them together.
 */
export const TermsLabel = () => (
  <>
    Acepto los{' '}
    <a
      target="_blank"
      href="https://terracoreapp.co/terminos/"
      className={TERMS_LINK}
      onClick={(e) => e.stopPropagation()}
    >
      Términos
    </a>
    , la{' '}
    <a
      target="_blank"
      href="https://terracoreapp.co/privacidad/"
      className={TERMS_LINK}
      onClick={(e) => e.stopPropagation()}
    >
      Política de privacidad
    </a>{' '}
    y la{' '}
    <a
      target="_blank"
      href="https://terracoreapp.co/habeas-data/"
      className={TERMS_LINK}
      onClick={(e) => e.stopPropagation()}
    >
      Política de Habeas Data
    </a>
  </>
)

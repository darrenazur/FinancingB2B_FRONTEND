'use client'

import { ROW_BUTTON_NEUTRAL } from './actions/rowButton'
import { t } from '../lib/captions/t'

// Opens the browser's print dialog (print, or Save as PDF). Hidden on the paper itself.
export default function PrintButton() {
  return <button type="button" onClick={() => window.print()} className={`${ROW_BUTTON_NEUTRAL} print:hidden`}>{t('UI_IS_PRINT')}</button>
}

import { TRANSLATE_LANGUAGES, type MessageKey, type TranslateLanguage } from '@kernel';
import type { SettingsService } from '@services';
import { useT } from '../i18n/locale-context';
import { useTranslateSettings } from '../reading/translate-settings';
import { aiHint } from './models-helpers';
import { SettingsEffectBadge } from './SettingsEffectBadge';
import { SettingsSegmented } from './SettingsSegmented';
import { useSecretKey } from './useSecretKey';

const TARGET_LANGUAGE_KEYS: Readonly<Record<TranslateLanguage, MessageKey>> = {
  中文: 'settings.models.translate.lang.zh',
  英文: 'settings.models.translate.lang.en',
  日文: 'settings.models.translate.lang.ja',
  韩文: 'settings.models.translate.lang.ko',
  法文: 'settings.models.translate.lang.fr',
  德文: 'settings.models.translate.lang.de',
  西班牙文: 'settings.models.translate.lang.es',
};

export interface TranslationCardProps {
  settings?: SettingsService;
}

/** 翻译方式与目标语言：跟随 AI Key 状态即时切换与保存。 */
export function TranslationCard({ settings }: TranslationCardProps) {
  const t = useT();
  const [translateState, updateTranslate] = useTranslateSettings();
  const key = useSecretKey(settings, 'llm');
  const aiDisabled = settings !== undefined && key.status !== 'configured';

  return (
    <section className="settings-card" data-search-anchor="card-translation">
      <div className="settings-card__head">
        <div className="settings-card__title-row">
          <h3 className="settings-card__title">{t('settings.models.translate.title')}</h3>
          <SettingsEffectBadge effect="autoSave" />
        </div>
        <p className="settings-card__desc">{t('settings.models.translate.desc')}</p>
      </div>
      <fieldset className="settings-fieldset">
        <legend className="settings-fieldset__legend">
          {t('settings.models.translate.modeLegend')}
        </legend>
        <SettingsSegmented
          ariaLabel={t('settings.models.translate.modeLegend')}
          value={translateState.mode}
          onChange={(mode) => updateTranslate({ mode })}
          options={[
            {
              id: 'ai',
              label: t('settings.models.translate.aiTitle'),
              title: aiHint(settings, key.status, t),
              disabled: aiDisabled,
            },
            {
              id: 'online',
              label: t('settings.models.translate.onlineTitle'),
              title: t('settings.models.translate.onlineDesc'),
            },
          ]}
        />
        <p className="settings-hint" data-testid="translate-mode-hint">
          {translateState.mode === 'ai'
            ? aiHint(settings, key.status, t)
            : t('settings.models.translate.onlineDesc')}
        </p>
        {aiDisabled && translateState.mode !== 'ai' ? (
          <p className="settings-hint">{aiHint(settings, key.status, t)}</p>
        ) : null}
      </fieldset>
      <label className="settings-field">
        <span>{t('settings.models.translate.targetLabel')}</span>
        <select
          aria-label={t('settings.models.translate.targetAria')}
          className="input input--select"
          value={translateState.targetLang}
          onChange={(event) =>
            updateTranslate({ targetLang: event.target.value as TranslateLanguage })
          }
        >
          {TRANSLATE_LANGUAGES.map((language) => (
            <option key={language} value={language}>
              {t(TARGET_LANGUAGE_KEYS[language])}
            </option>
          ))}
        </select>
      </label>
    </section>
  );
}

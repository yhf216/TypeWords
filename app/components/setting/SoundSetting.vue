<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { Option, Select, Slider, Switch, VolumeIcon } from '@/base'
import SettingItem from './SettingItem.vue'
import SoundMasterControl from './SoundMasterControl.vue'
import { useSettingStore } from '@/core/stores/setting.ts'
import { ENV, SoundFileOptions } from '@/core/config/env.ts'
import { getBrowserKey, getAudioFileUrl, usePlayAudio, useTTsPlayAudio } from '@/core/hooks/sound.ts'
import { getSpeechVoices } from '@/core/utils/speech'
import { combineTtsVoices } from '@/core/utils/tts-voices'
import type { TtsVoiceOption } from '@/core/utils/tts-voices'
import { ONLINE_VOICES, getOnlineVoice } from '../../../shared/online-voices'
import { useI18n } from 'vue-i18n'
import { withAppBaseURL } from '@/core/utils/base-url'
import {
  useSoundMasterSettings,
  SOUND_VOLUME_ITEMS,
  SOUND_SPEED_ITEMS,
} from '@/core/composables/useSoundMasterSettings.ts'

const settingStore = useSettingStore()
const { t, te, locale } = useI18n()
const say = (key: string, fallback: string) => te(key) ? t(key) : fallback
const {
  volumeExpanded,
  volumeIsUnified,
  volumeMaster,
  volumeToggleExpanded,
  speedExpanded,
  speedIsUnified,
  speedMaster,
  speedToggleExpanded,
} = useSoundMasterSettings()

const showVolumeSubsInSections = computed(() => !volumeIsUnified.value && !volumeExpanded.value)
const showSpeedSubsInSections = computed(() => !speedIsUnified.value && !speedExpanded.value)
const showVolumeSubsInMaster = computed(() => volumeExpanded.value)
const showSpeedSubsInMaster = computed(() => speedExpanded.value)

// ---- TTS 声色 ----
const browserVoices = ref<SpeechSynthesisVoice[]>([])
const windowsVoices = ref<{ name: string; lang: string }[]>([])
const onlineReady = ref(true)
const ttsVoiceList = computed(() => combineTtsVoices(browserVoices.value, windowsVoices.value, ONLINE_VOICES, settingStore.ttsOnlineEnabled))
const voiceLabel = (voice: TtsVoiceOption) => {
  if (voice.provider !== 'edge') return voice.name
  let language = voice.lang
  try { language = new Intl.DisplayNames([locale.value], { type: 'language' }).of(voice.lang) ?? voice.lang } catch {}
  const gender = voice.gender === 'Female' ? say('tts_female', 'Female') : say('tts_male', 'Male')
  return `${voice.name} · ${language} · ${gender}`
}
const automaticLabel = computed(() => settingStore.ttsOnlineEnabled ? say('tts_auto_online', 'Automatic (online first)') : say('tts_auto_local', 'Automatic (local)'))

let removeVoiceListener: (() => void) | undefined
onMounted(() => {
  void fetch(withAppBaseURL('/api/online-voices'), { signal: AbortSignal.timeout(3000) })
    .then(response => response.ok ? response.json() : null)
    .then(result => { onlineReady.value = result?.available === true })
    .catch(() => { onlineReady.value = false })
  void fetch(withAppBaseURL('/api/local-voices'), { signal: AbortSignal.timeout(16000) })
    .then(response => response.ok ? response.json() : null)
    .then(result => { windowsVoices.value = result?.voices ?? [] })
    .catch(() => {})
  if (typeof speechSynthesis === 'undefined') return
  const load = () => {
    browserVoices.value = speechSynthesis.getVoices()
  }
  load()
  speechSynthesis.addEventListener('voiceschanged', load)
  removeVoiceListener = () => speechSynthesis.removeEventListener('voiceschanged', load)
  void getSpeechVoices(speechSynthesis).then(load)
})
onUnmounted(() => removeVoiceListener?.())

const browserKey = getBrowserKey()

const currentTtsVoice = computed({
  get() {
    return settingStore.ttsVoiceMap?.find(v => v.key === browserKey)?.voice ?? ''
  },
  set(voiceName: string) {
    const map = settingStore.ttsVoiceMap ? [...settingStore.ttsVoiceMap] : []
    const idx = map.findIndex(v => v.key === browserKey)
    if (idx >= 0) {
      map[idx] = { key: browserKey, voice: voiceName }
    } else {
      map.push({ key: browserKey, voice: voiceName })
    }
    settingStore.ttsVoiceMap = map
  },
})

const exampleText = 'How are you? I am fine, thank you. And you?'
const ttsPlay = useTTsPlayAudio()

function previewTtsVoice(voiceName: string) {
  ttsPlay(exampleText, { voiceName, volume: settingStore.sentenceSoundVolume / 100, rate: settingStore.sentenceSoundSpeed })
}
</script>

<template>
  <div>
    <!-- 总音量 / 总倍速 -->
    <SoundMasterControl
      v-model="volumeMaster"
      type="volume"
      :is-unified="volumeIsUnified"
      :expanded="volumeExpanded"
      :show-subs-in-master="showVolumeSubsInMaster"
      :items="SOUND_VOLUME_ITEMS"
      @toggle-expanded="volumeToggleExpanded()"
    />
    <SoundMasterControl
      v-model="speedMaster"
      type="speed"
      :is-unified="speedIsUnified"
      :expanded="speedExpanded"
      :show-subs-in-master="showSpeedSubsInMaster"
      :items="SOUND_SPEED_ITEMS"
      @toggle-expanded="speedToggleExpanded()"
    />

    <div class="line"></div>

    <!-- 单词发音 -->
    <SettingItem :mainTitle="$t('word_pronunciation')" />

    <SettingItem :title="$t('word_auto_pronunciation')">
      <Switch v-model="settingStore.wordSound" />
    </SettingItem>
    <SettingItem :title="$t('pronunciation_accent')" :desc="$t('pronunciation_accent_desc')">
      <Select v-model="settingStore.soundType" :placeholder="$t('please_select')" class="w-50!">
        <Option :label="$t('us_accent')" value="us" />
        <Option :label="$t('uk_accent')" value="uk" />
      </Select>
    </SettingItem>
    <SettingItem v-if="showVolumeSubsInSections" :title="$t('volume')">
      <Slider v-model="settingStore.wordSoundVolume" showText showValue unit="%" />
    </SettingItem>
    <SettingItem v-if="showSpeedSubsInSections" :title="$t('speed')">
      <Slider v-model="settingStore.wordSoundSpeed" :step="0.1" :min="0.5" :max="3" showText showValue />
    </SettingItem>

    <!-- 例句发音 -->
    <div class="line"></div>
    <SettingItem :mainTitle="$t('sentence_pronunciation')" />
    <SettingItem :title="$t('auto_play_first_sentence')" :desc="$t('auto_play_first_sentence_desc')">
      <Switch v-model="settingStore.autoPlayFirstSentence" />
    </SettingItem>
    <SettingItem v-if="showVolumeSubsInSections" :title="$t('sentence_volume')">
      <Slider v-model="settingStore.sentenceSoundVolume" showText showValue unit="%" />
    </SettingItem>
    <SettingItem v-if="showSpeedSubsInSections" :title="$t('sentence_speed')">
      <Slider v-model="settingStore.sentenceSoundSpeed" :step="0.1" :min="0.5" :max="3" showText showValue />
    </SettingItem>
    <SettingItem :title="say('tts_online_enabled', 'Allow online natural voices')" :desc="say('tts_online_desc', 'Online speech sends the text to Microsoft. Unavailable requests fall back to a local voice; cached audio can be reused offline.')">
      <Switch v-model="settingStore.ttsOnlineEnabled" class="tts-online-switch" />
    </SettingItem>
    <div v-if="settingStore.ttsOnlineEnabled && !onlineReady" class="text-sm text-orange-500 mb-2">
      {{ say('tts_online_not_ready', 'The online speech component is not ready. Local voices remain available.') }}
    </div>
    <div v-if="!settingStore.ttsOnlineEnabled && getOnlineVoice(currentTtsVoice)" class="text-sm opacity-70 mb-2">
      {{ say('tts_online_paused', 'Online speech is off. The saved voice will be used again when enabled; playback currently uses a local voice.') }}
    </div>
    <SettingItem :title="$t('tts_voice_setting_title')" :desc="$t('tts_voice_setting_desc')">
      <Select
        v-model="currentTtsVoice"
        :options="[{ value: '', label: automaticLabel }, ...ttsVoiceList.map(v => ({ value: v.value, label: voiceLabel(v) }))]"
        :placeholder="ttsVoiceList.length ? $t('tts_select_placeholder') : $t('tts_no_voice_available')"
        class="w-110! max-w-full tts-voice-select"
      >
        <Option :label="automaticLabel" value="" />
        <Option v-for="voice in ttsVoiceList" :key="voice.value" :label="voiceLabel(voice)" :value="voice.value" :disabled="voice.disabled">
          <div class="flex justify-between items-center gap-2 w-full" :title="voiceLabel(voice)">
            <span class="truncate">{{
              voiceLabel(voice) + `（${voice.localService ? $t('tts_local_voice') : $t('tts_network_voice')}）`
            }}</span>
            <VolumeIcon v-if="!voice.disabled" :time="100" @click.stop="previewTtsVoice(voice.value)" />
          </div>
        </Option>
      </Select>
    </SettingItem>
    <div>{{ $t('tts_voice_preview_sentence') }}{{ exampleText }}</div>
    <div v-if="!ttsVoiceList.some(v => !v.disabled)" class="text-sm text-orange-500 mt-1 mb-2">
      {{ $t('tts_no_voice_warning') }}
    </div>

    <!-- 文章音效 -->
    <div class="line"></div>
    <SettingItem :mainTitle="$t('article_sound_settings')" />
    <SettingItem :title="$t('auto_play_sentence')">
      <Switch v-model="settingStore.articleSound" />
    </SettingItem>
    <SettingItem :title="$t('play_next_after_end')">
      <Switch v-model="settingStore.articleAutoPlayNext" />
    </SettingItem>
    <SettingItem v-if="showVolumeSubsInSections" :title="$t('article_volume')">
      <Slider v-model="settingStore.articleSoundVolume" showText showValue unit="%" />
    </SettingItem>
    <SettingItem v-if="showSpeedSubsInSections" :title="$t('article_speed')">
      <Slider v-model="settingStore.articleSoundSpeed" :step="0.1" :min="0.5" :max="3" showText showValue />
    </SettingItem>

    <!-- 按键音效 -->
    <div class="line"></div>
    <SettingItem :mainTitle="$t('keyboard_sound_settings')" />
    <SettingItem :title="$t('keyboard_sound')">
      <Switch v-model="settingStore.keyboardSound" />
    </SettingItem>
    <SettingItem :title="$t('keyboard_sound_effect')">
      <Select v-model="settingStore.keyboardSoundFile" :placeholder="$t('please_select')" class="w-50!">
        <Option v-for="item in SoundFileOptions" :key="item.value" :label="item.label" :value="item.value">
          <div class="flex justify-between items-center w-full">
            <span>{{ item.label }}</span>
            <VolumeIcon :time="100" @click="usePlayAudio(ENV.RESOURCE_URL + getAudioFileUrl(item.value)[0])" />
          </div>
        </Option>
      </Select>
    </SettingItem>
    <SettingItem v-if="showVolumeSubsInSections" :title="$t('volume')">
      <Slider v-model="settingStore.keyboardSoundVolume" showText showValue unit="%" />
    </SettingItem>

    <!-- 效果音 -->
    <div class="line"></div>
    <SettingItem :mainTitle="$t('effect_sound_settings')" />
    <SettingItem :title="$t('effect_sound')">
      <Switch v-model="settingStore.effectSound" />
    </SettingItem>
    <SettingItem v-if="showVolumeSubsInSections" :title="$t('effect_volume')">
      <Slider v-model="settingStore.effectSoundVolume" showText showValue unit="%" />
    </SettingItem>
  </div>
</template>

<style scoped lang="scss">
.line {
  border-bottom: 1px solid var(--color-line, #c4c3c3);
  margin: 0.8rem 0;
}
</style>

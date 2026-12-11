import type { Component } from 'vue'
import {
  Activity,
  BatteryCharging,
  Bluetooth,
  Copy,
  Cpu,
  KeyRound,
  Radio,
  ScanLine,
  Search,
  Waves,
  Wifi,
  Wrench,
} from 'lucide-vue-next'

export interface QuickAction {
  id: string
  title: string
  body: string
  icon: Component
  /** The command page to open. */
  command: string
  /** Optional command line to prefill, e.g. with a flag set. */
  line?: string
  /** Read-only actions run as soon as the page opens. */
  autorun?: boolean
}

export interface QuickActionGroup {
  id: string
  title: string
  actions: QuickAction[]
}

export const QUICK_ACTIONS: QuickActionGroup[] = [
  {
    id: 'identify',
    title: 'Identify a card',
    actions: [
      {
        id: 'auto',
        title: 'What is this card?',
        body: 'Tries every low and high frequency reader and reports what it finds.',
        icon: Search,
        command: 'auto',
        autorun: true,
      },
      {
        id: 'lf-search',
        title: 'Scan 125 kHz',
        body: 'Prox fobs and badges: EM4100, HID Prox, Indala, T5577…',
        icon: Waves,
        command: 'lf search',
        autorun: true,
      },
      {
        id: 'hf-search',
        title: 'Scan 13.56 MHz',
        body: 'MIFARE, NTAG, iCLASS, DESFire, phones and bank cards.',
        icon: ScanLine,
        command: 'hf search',
        autorun: true,
      },
    ],
  },
  {
    id: 'copy',
    title: 'Copy a badge',
    actions: [
      {
        id: 'em-clone',
        title: 'Clone an EM4100',
        body: 'Write an EM4100 ID onto a T5577 blank. Scan the original first to get its ID.',
        icon: Copy,
        command: 'lf em 410x clone',
      },
      {
        id: 'hid-clone',
        title: 'Clone a HID Prox',
        body: 'Write a HID Prox badge onto a T5577 blank, from its raw value or facility and card number.',
        icon: Copy,
        command: 'lf hid clone',
      },
      {
        id: 't55-detect',
        title: 'Check a T5577 blank',
        body: 'Detects the blank’s configuration before or after writing.',
        icon: Radio,
        command: 'lf t55xx detect',
        autorun: true,
      },
      {
        id: 'mf-autopwn',
        title: 'Crack a MIFARE Classic',
        body: 'Recovers every sector key and saves a full dump of the card.',
        icon: KeyRound,
        command: 'hf mf autopwn',
      },
    ],
  },
  {
    id: 'device',
    title: 'Device',
    actions: [
      {
        id: 'status',
        title: 'Status & battery',
        body: 'Memory, FPGA, battery, wireless module and link speed.',
        icon: Activity,
        command: 'hw status',
        autorun: true,
      },
      {
        id: 'tune',
        title: 'Check antennas',
        body: 'Measures the LF and HF antenna voltages.',
        icon: Wrench,
        command: 'hw tune',
        autorun: true,
      },
      {
        id: 'version',
        title: 'Firmware version',
        body: 'Client, bootrom, firmware and FPGA versions.',
        icon: Cpu,
        command: 'hw version',
        autorun: true,
      },
      {
        id: 'autooff',
        title: 'Power & auto-off',
        body: 'Choose when the PM5 turns itself off on battery.',
        icon: BatteryCharging,
        command: 'hw bwm autooff',
      },
      {
        id: 'ble',
        title: 'Bluetooth settings',
        body: 'Name, pairing, bonded devices and TX power.',
        icon: Bluetooth,
        command: 'hw bwm ble status',
        autorun: true,
      },
      {
        id: 'wifi',
        title: 'WiFi',
        body: 'Join a network so a client can connect over WiFi.',
        icon: Wifi,
        command: 'hw bwm wifi',
      },
    ],
  },
]

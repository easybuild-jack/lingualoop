/**
 * SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
 * Required Notice: Copyright 2026 easybuild-jack (https://github.com/easybuild-jack/lingualoop | https://www.lingualoop.com.cn)
 */

'use client'

import { create } from 'zustand'
import { persist, createJSONStorage } from 'zustand/middleware'
import { createEncryptedFieldsStorage } from '@/lib/localSecret'
import {
  DEFAULT_OBJECT_STORAGE_CONFIG,
  type AliyunOssConfig,
  type ObjectStorageConfig,
  type ObjectStorageProvider,
  type TencentCosConfig,
} from '@/lib/storage/objectStorageConfig'

interface ObjectStorageState {
  config: ObjectStorageConfig
  setProvider: (provider: ObjectStorageProvider) => void
  updateAliyun: (patch: Partial<AliyunOssConfig>) => void
  updateTencent: (patch: Partial<TencentCosConfig>) => void
  resetConfig: () => void
}

const encryptedStorage = createEncryptedFieldsStorage([
  ['config', 'aliyun', 'accessKeyId'],
  ['config', 'aliyun', 'accessKeySecret'],
  ['config', 'tencent', 'secretId'],
  ['config', 'tencent', 'secretKey'],
])

export const useObjectStorageStore = create<ObjectStorageState>()(
  persist(
    (set) => ({
      config: DEFAULT_OBJECT_STORAGE_CONFIG,
      setProvider: (provider) =>
        set((state) => ({
          config: { ...state.config, provider },
        })),
      updateAliyun: (patch) =>
        set((state) => ({
          config: {
            ...state.config,
            aliyun: { ...state.config.aliyun, ...patch },
          },
        })),
      updateTencent: (patch) =>
        set((state) => ({
          config: {
            ...state.config,
            tencent: { ...state.config.tencent, ...patch },
          },
        })),
      resetConfig: () => set({ config: DEFAULT_OBJECT_STORAGE_CONFIG }),
    }),
    {
      name: 'lingualoop_object_storage_v1',
      storage: createJSONStorage(() => encryptedStorage),
    }
  )
)

import type { Metadata } from 'next';
import { PageHeader } from '../_components/page-header';
import { SettingsLlmForm } from '../_components/settings-llm-form';

export const metadata: Metadata = {
  title: '设置',
};

export default function SettingsPage() {
  return (
    <>
      <PageHeader
        title="设置"
        description="配置本地工作台的大语言模型提供方。设置保存在本机数据目录，刷新或重启后仍然有效。"
      />
      <SettingsLlmForm />
    </>
  );
}

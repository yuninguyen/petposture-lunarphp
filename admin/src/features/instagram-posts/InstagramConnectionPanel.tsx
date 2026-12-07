import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import toast from 'react-hot-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import {
  InstagramConnection,
  checkInstagramConnection,
  connectInstagram,
  disconnectInstagram,
  fetchInstagramConnection,
  instagramConnectionKey,
} from './api';

type ApiError = Error & { status?: number; data?: { errors?: Record<string, string[]> } };

/**
 * The Instagram account the posts are published to. The token is typed here, checked against Instagram, and kept on
 * the server: it is never shown again, so the field is always empty and a replacement is entered whole.
 */
function ConnectForm({ connected, startOpen }: { connected: boolean; startOpen: boolean }) {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [accountId, setAccountId] = useState('');
  const [token, setToken] = useState('');
  const [errors, setErrors] = useState<{ account_id?: string; access_token?: string; form?: string }>({});

  const connectMutation = useMutation({
    mutationFn: () => connectInstagram(accountId.trim(), token.trim()),
    onSuccess: (result) => {
      setErrors({});
      setAccountId('');
      setToken('');
      queryClient.setQueryData(instagramConnectionKey, result);
      toast.success(t('instagram_connect.connected_success', { username: result.username ?? '' }));
    },
    onError: (error: ApiError) => {
      if (error.status === 422) {
        const fields = error.data?.errors ?? {};
        setErrors({
          account_id: fields.account_id?.[0],
          access_token: fields.access_token?.[0],
          form: fields.account_id || fields.access_token ? undefined : error.message,
        });
        return;
      }
      toast.error(error.message || t('common.error_occurred'));
    },
  });

  return (
    <details className="mt-4 border-t border-slate-100 pt-3" open={startOpen}>
      <summary className="cursor-pointer text-sm font-medium text-slate-700">
        {t(connected ? 'instagram_connect.replace_title' : 'instagram_connect.form_title')}
      </summary>
      <form
        className="mt-3 space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (accountId.trim() !== '' && token.trim() !== '') connectMutation.mutate();
        }}
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="ig-account-id" className="mb-1 block text-xs font-medium text-slate-500">{t('instagram_connect.account_id')}</label>
            <Input id="ig-account-id" inputMode="numeric" autoComplete="off" value={accountId} onChange={(event) => setAccountId(event.target.value)} />
            {errors.account_id ? <p className="mt-1 text-xs text-red-600">{errors.account_id}</p> : <p className="mt-1 text-xs text-slate-500">{t('instagram_connect.account_id_hint')}</p>}
          </div>
          <div>
            <label htmlFor="ig-access-token" className="mb-1 block text-xs font-medium text-slate-500">{t('instagram_connect.access_token')}</label>
            <PasswordInput id="ig-access-token" autoComplete="new-password" value={token} onChange={(event) => setToken(event.target.value)} />
            {errors.access_token ? <p className="mt-1 text-xs text-red-600">{errors.access_token}</p> : <p className="mt-1 text-xs text-slate-500">{t('instagram_connect.access_token_hint')}</p>}
          </div>
        </div>

        {errors.form && <p role="alert" className="text-sm text-red-700">{errors.form}</p>}

        <Button type="submit" variant="primary" disabled={connectMutation.isPending || accountId.trim() === '' || token.trim() === ''}>
          {t(connectMutation.isPending ? 'instagram_connect.connecting' : 'instagram_connect.connect')}
        </Button>
      </form>
    </details>
  );
}

function statusText(connection: InstagramConnection, t: (key: string, options?: Record<string, unknown>) => string): string {
  return t('instagram_connect.connected_as', { username: connection.username ?? '—' });
}

/** Who Instagram is connected as, with the buttons to check, replace or disconnect it. */
export function InstagramConnectionPanel() {
  const { t } = useTranslation();
  const queryClient = useQueryClient();
  const [confirmingDisconnect, setConfirmingDisconnect] = useState(false);

  const connectionQuery = useQuery({ queryKey: instagramConnectionKey, queryFn: fetchInstagramConnection });
  const connection = connectionQuery.data;

  const checkMutation = useMutation({
    mutationFn: checkInstagramConnection,
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: instagramConnectionKey });
      toast.success(t('instagram_connect.check_ok', { username: result.checked_username ?? result.username ?? '' }));
    },
    onError: (error: Error) => toast.error(error.message || t('common.error_occurred')),
  });

  const disconnectMutation = useMutation({
    mutationFn: disconnectInstagram,
    onSuccess: (result) => {
      queryClient.setQueryData(instagramConnectionKey, result);
      setConfirmingDisconnect(false);
      toast.success(t('instagram_connect.disconnected_success'));
    },
    onError: (error: Error) => toast.error(error.message || t('common.error_occurred')),
  });

  if (connectionQuery.isError) {
    return <p className="mb-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{t('instagram_connect.load_error')}</p>;
  }

  if (!connection) return null;

  const connected = connection.connected === true;

  return (
    <section className="mb-4 rounded-xl border border-slate-200 bg-white p-4" aria-label={t('instagram_connect.title')}>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">{t('instagram_connect.title')}</h2>
          {connected ? (
            <>
              <p className="mt-1 text-sm text-slate-600">{statusText(connection, t)}</p>
              {connection.source === 'env' && <p className="mt-1 text-xs text-slate-500">{t('instagram_connect.source_env')}</p>}
            </>
          ) : (
            <p className="mt-1 text-sm text-slate-500">{t('instagram_connect.not_connected')}</p>
          )}
        </div>

        {connected && !confirmingDisconnect && (
          <div className="flex gap-2">
            <Button variant="secondary" disabled={checkMutation.isPending} onClick={() => checkMutation.mutate()}>
              {t(checkMutation.isPending ? 'instagram_connect.checking' : 'instagram_connect.check')}
            </Button>
            <Button variant="secondary" onClick={() => setConfirmingDisconnect(true)}>{t('instagram_connect.disconnect')}</Button>
          </div>
        )}
      </div>

      {confirmingDisconnect && (
        <div className="mt-3 flex flex-col gap-3 rounded-lg bg-slate-50 p-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm text-slate-700">{t(connection.source === 'env' ? 'instagram_connect.disconnect_confirm_env' : 'instagram_connect.disconnect_confirm')}</p>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setConfirmingDisconnect(false)} disabled={disconnectMutation.isPending}>{t('instagram_connect.cancel')}</Button>
            <Button variant="primary" onClick={() => disconnectMutation.mutate()} disabled={disconnectMutation.isPending}>{t('instagram_connect.disconnect_yes')}</Button>
          </div>
        </div>
      )}

      <ConnectForm connected={connected} startOpen={!connected} />
    </section>
  );
}

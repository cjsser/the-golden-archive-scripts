"""Regression checks for safe startup after a local health-check timeout."""
import importlib.util
import json
from pathlib import Path
import socket
import sys
from unittest.mock import Mock, patch

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root))
import launcher

checks = []
ready = {'reachable': True, 'payload': {'ok': True, 'players': 48, 'awards': 70}}
timeout = {'reachable': None, 'payload': None, 'kind': 'timeout', 'reason': 'TimeoutError: timed out'}
process = Mock(pid=1234)
process.poll.return_value = None

with patch.object(launcher, 'probe', side_effect=[timeout, ready]), patch.object(launcher, 'port_availability', return_value={'free': True}) as ports, patch.object(launcher, 'spawn_hidden', return_value=process) as spawn:
    result = launcher.ensure_service('archive')
    assert result.ready and not result.reused
    ports.assert_called_once_with(launcher.URL)
    spawn.assert_called_once_with('server.py', [], 'archive-server.log')
    process.terminate.assert_not_called()
checks.append('Timed-out health check plus proven-free port starts exactly one archive')

for free in (False, None):
    with patch.object(launcher, 'probe', return_value=timeout), patch.object(launcher, 'port_availability', return_value={'free': free}), patch.object(launcher, 'spawn_hidden') as spawn:
        assert not launcher.ensure_service('archive').ready
        spawn.assert_not_called()
    checks.append(f'Timeout with port availability {free} never starts or replaces a process')

with patch.object(launcher, 'probe', return_value={**timeout, 'kind': 'unavailable', 'reason': 'PermissionError'}), patch.object(launcher, 'port_availability') as ports, patch.object(launcher, 'spawn_hidden') as spawn:
    assert not launcher.ensure_service('archive').ready
    ports.assert_not_called()
    spawn.assert_not_called()
checks.append('Permission failures do not trigger port retries or startup')

with patch.object(launcher, 'probe', return_value=ready), patch.object(launcher, 'spawn_hidden') as spawn, patch.object(launcher, 'port_availability') as ports:
    result = launcher.ensure_service('archive')
    assert result.ready and result.reused
    spawn.assert_not_called()
    ports.assert_not_called()
checks.append('Existing valid archive is reused unchanged')

with patch.object(launcher, 'probe', return_value={'reachable': True, 'payload': {'service': 'other'}}), patch.object(launcher, 'spawn_hidden') as spawn:
    result = launcher.ensure_service('archive')
    assert not result.ready and result.reused
    spawn.assert_not_called()
checks.append('Unrelated service is never replaced')

with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as reserved:
    if sys.platform == 'win32':
        reserved.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
    reserved.bind(('127.0.0.1', 0))
    url = f'http://127.0.0.1:{reserved.getsockname()[1]}'
    assert launcher.port_availability(url)['free'] is not True
checks.append('Actual exclusive bind cannot claim an already-reserved loopback port')
assert launcher.port_availability(url)['free'] is True
checks.append('Released loopback port is confirmed free and closed after inspection')

with patch.object(launcher, 'probe', side_effect=[timeout, {'reachable': True, 'payload': None}]), patch.object(launcher, 'spawn_hidden') as spawn, patch.object(launcher, 'port_availability') as ports:
    assert launcher.main(['--check']) == 1
    spawn.assert_not_called()
    ports.assert_not_called()
checks.append('Read-only status check still starts no service and binds no port')

report = {'passed': len(checks), 'total': len(checks), 'checks': checks, 'scope': 'Mocked startup lifecycle plus real exclusive loopback bind checks; browser availability is separately verified.'}
(root/'research/launcher-recovery-verification.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
print(json.dumps(report, indent=2))

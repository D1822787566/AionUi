# file.prepare Windows x64 resources

This directory is the pinned, offline input for `node scripts/prepare-file-prepare.js`.
The build copies its verified files to `resources/bundled-file-prepare/win32-x64`;
electron-builder includes that directory outside ASAR. The host injects its installed
absolute directory as `AIONUI_FILE_PREPARE_HOME`, even when resources are missing.
The runtime uses the manifest to hash every listed file. It does not download SCP
or search system PATH. `config.json` contains deployment endpoints, not user file
or conversation directories. Changing a resource requires updating its pinned hash.

## Binary provenance

- Publisher: Microsoft / PowerShell Win32-OpenSSH.
- Release: [v9.8.3.0p2-Preview](https://github.com/PowerShell/Win32-OpenSSH/releases/tag/v9.8.3.0p2-Preview).
- Product: OpenSSH_9.8p2 for Windows; PE file version 9.8.3.0, AMD64.
- Original, unmodified [ZIP](https://github.com/PowerShell/Win32-OpenSSH/releases/download/v9.8.3.0p2-Preview/OpenSSH-Win64.zip), GitHub asset ID 247507313.
- ZIP SHA256: `0ca131f3a78f404dc819a6336606caec0db1663a692ccc3af1e90232706ada54`.
- Retrieved with certificate-verified HTTPS from the official GitHub asset API,
  following its HTTPS redirect. The GitHub asset has no published digest; this is
  the SHA256 of the retrieved artifact, not a publisher checksum claim.
- `scp.exe`, `ssh.exe`, `libcrypto.dll`, `LICENSE.txt`, and `NOTICE.txt` retain the
  exact bytes from `OpenSSH-Win64/` in that ZIP. Per-file SHA256 is in `manifest.json`.
- Authenticode on `scp.exe` validates as Microsoft Corporation on this machine.
- The release is labelled Preview by its publisher. Its inclusion establishes a
  reproducible candidate resource, not acceptance of intranet/DLP behavior.

## Dependencies and redistribution

PE imports were inspected for these exact files. `scp.exe` imports Windows
CRYPT32, WS2_32, SHLWAPI, KERNEL32, USER32 and ADVAPI32. It has no additional
non-system DLL import. `ssh.exe` additionally imports the bundled `libcrypto.dll`
(LibreSSL 4.0.0.0) and Windows USERENV and Secur32. `libcrypto.dll` imports Windows
WS2_32, ntdll, bcrypt and KERNEL32. None has delay-loaded DLL imports. There is no
MSYS, Cygwin, Python, Java or separate Visual C++ runtime dependency.

The complete upstream `LICENSE.txt` and `NOTICE.txt` accompany the binaries.
OpenSSH's BSD-style notices allow binary redistribution with retained notices;
`NOTICE.txt` also retains the included LibreSSL notices. No Windows inbox
executable or Windows System32 DLL is redistributed in this bundle.

## CMD and UNC validation

The source at [scp.c v9.8.3.0](https://github.com/PowerShell/openssh-portable/blob/v9.8.3.0/scp.c)
contains a Windows local-to-local copy branch. A UNC path is a local filesystem
source for SCP; this operation does not require an SSH server or credentials.
The focused resource test runs the actual pinned binary via CMD, then performs
CMD move and compares source/result hashes in an isolated test directory. To run
that test on a Windows x64 host that exposes its TEMP directory through SMB:

```powershell
$env:TEMP='D:/DevCaches/temp'
$env:TMP=$env:TEMP
$env:AIONUI_FILE_PREPARE_TEST_UNC_ROOT='\\localhost\D$\DevCaches\temp'
node node_modules/vitest/vitest.mjs run tests/unit/assets/prepareFilePrepare.test.ts --maxWorkers=2
```

The UNC root must refer to the same directory as TEMP; the test creates only its
own child directory. The command PATH is emptied while invoking the bundle.
The test covers local SMB/CMD behavior; the company file server and DLP migration
remain separate integration acceptance with the Rust workflow.

The real pinned-binary test uses fixed ASCII commands on CMD stdin. SCP runs with
`/d /v:on /q`; environment values retain a literal pair of quotes around the UNC
source for SCP's internal Windows copy call. Its destination is a generated bare
filename, and CMD's working directory is the local work directory. CMD move runs
separately with `/d /v:off /q` and quoted environment values to restore the name.
The process result and source/result hashes must all pass.

This route has passed with Chinese characters, spaces, `%PATH%`, `!literal!`, and
`&` in the bundle and local work directories, spaces/`&`/`!literal!` in the UNC
source directory, and special characters in the restored original filename. A
missing UNC source fails, and CMD move preserves an existing destination.

An actual percent character in the configured shared source path remains
unsupported because SCP's internal copy command performs percent expansion;
Core diagnoses it as `file_scp_path_unsupported` before starting SCP. The default
`\\172.80.130.52\uploads` root has no percent character. The caller must also pass
ordinary Windows paths to CMD instead of `\\?\` extended paths. Unquoted legacy
invocation fails on spaced UNC paths in both 9.8.3.0 and the separately tested
official 10.4.0.0p1 Preview; that failure does not apply to the verified retained
quotes/relative destination route described above.

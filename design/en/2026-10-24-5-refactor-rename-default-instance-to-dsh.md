# Rename the default instance from `default` to `dsh`

## Direct cause

The user asked: "默认实例名 default 改成 dsh" — rename the default instance name from `default` to `dsh`.

The first instance — the one created by pressing Enter with an empty name when no instance exists — used to be called `default`.

## Solution

- `DEFAULT_SPACE_NAME` in `space.ts` becomes `'dsh'`, with a comment explaining why that name.
- The comment in `main.ts`'s `createNewSpace` that said "the name `default` is reserved for the first instance" now says `dsh`.
- Every `-t default` example in `README.md` and `README.zh.md` becomes `-t dsh`, and the `default` in the creation instructions follows suit.
- The matching paragraph in both `current.md` files is updated.

## Approach

The change is a single constant, but that constant decides three visible behaviours: the prompt text (`实例名（直接回车用 dsh，:q 退出）`), the typical `-t` value, and every example command in the READMEs. So changing the constant obliges the prose to follow everywhere — otherwise a user copying `-t default` from the README gets "instance not found" while the code itself is fine. After the bulk `-replace '-t default','-t dsh'` pass, the line numbers were checked one by one because a bulk replacement in documentation can both miss (differently worded spots) and over-reach (`--reporter=default` and similar unrelated uses of the word); measured, both patterns hit only the intended lines and left `--reporter=default` and phrases like "default instance" untouched.

`dsh` rather than `default` is a meaningful choice: this instance *is* the local dsh data set — its `data/` is the DSH_HOME, and it is what `-r` launches without `-t`. `default` only says "this is the fallback", leaving the reader to ask which thing it is the fallback *for*; `dsh` answers that directly and reads naturally alongside `web`, dsh's built-in default profile name.

No migration is needed: `instances/` is currently empty (verified), so no existing `default` instance can be orphaned by the rename. Anyone upgrading from an older version keeps an instance still named `default` and still working — `DEFAULT_SPACE_NAME` is read only when creating the first instance with an empty name, and makes no assumption about or lookup of existing instances.

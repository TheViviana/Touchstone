# ADR 0006 · 空库最小元数据口径

- 状态：已接受
- 日期：2026-12-21

## 背景

`Plan.md` M0 验收要求“空库可启动并写入最小元数据”，但没有定义“最小元数据”指什么；`schema_migrations` 的版本行只证明迁移执行过，不能说明工作区何时初始化、由哪个版本创建。

## 决策

空库首次启动（执行 `db::migrate`）后，除 `schema_migrations` 的版本行外，`settings` 表必须幂等写入三条种子：

| key                        | value                                  | 含义                   |
| -------------------------- | -------------------------------------- | ---------------------- |
| `schema_version`           | 最新迁移文件名（当前 `0001_init.sql`） | 当前库结构版本         |
| `app_version`              | `CARGO_PKG_VERSION`                    | 首次创建该库的应用版本 |
| `workspace_initialized_at` | 首次初始化时间的 RFC3339 字符串        | 工作区初始化时间       |

约束：

- 使用 `INSERT OR IGNORE`：重复启动不覆盖既有值，不重置初始化时间。
- 只写上述三项；用户偏好、路径与密钥不进入该表，密钥永不入库。
- 测试使用临时目录，不读用户真实配置。

## 后果

- M0 验收“写入最小元数据”有可断言的口径，`db::migrate` 的测试直接检查 `settings` 内容。
- 后续新增设置项必须走显式迁移或 `INSERT OR IGNORE`，不得静默改写已有值。

## 参考

- `Plan.md` M0 验收“SQLite 迁移可重复执行；`schema_migrations` 有记录；空库可启动并写入最小元数据”
- `docs/superpowers/specs/2026-12-20-touchstone-workbench-design.md` 6.4

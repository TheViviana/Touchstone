const toolsDir = process.env.RAG2_TOOLS_DIR ?? '/Users/zero/RAG2/output/tools';
const bridge = process.env.TOUCHSTONE_RAG_BRIDGE ?? `${toolsDir}/rag_bridge.py`;
const build = process.env.TOUCHSTONE_RAG_BUILD ?? `${toolsDir}/index_build.py`;

process.stderr.write(
  [
    'test:smoke:isolated 尚未实现：它依赖 M3 的发布服务与隔离桥适配器。',
    `已检查配置路径：build=${build} bridge=${bridge}`,
    'M3 完成后本命令必须在 8011 + 临时文档目录上跑通，生产 8010 零写入。',
  ].join('\n') + '\n',
);
process.exit(2);

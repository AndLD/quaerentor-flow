# Infrastructure layer

The adapters of the ports (Tavily, Google News, the outlets' RSS feeds, Gemini, the MongoDB repositories, the Telegram publisher, the file loaders), the configuration and the logger. It imports the application and the domain, never the interfaces. The layers and their direction: [stack §2](../../../../docs/engineering/stack.md#2-architecture-and-layering).

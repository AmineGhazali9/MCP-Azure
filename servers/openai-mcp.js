import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { OpenAIClient, AzureKeyCredential } from '@azure/openai';
import dotenv from 'dotenv';

dotenv.config();

class OpenAIMCP {
  constructor() {
    this.server = new Server({
      name: 'azure-openai',
      version: '1.0.0',
    }, {
      capabilities: {
        tools: {},
        resources: {},
      },
    });

    // Configuration Azure OpenAI
    this.client = new OpenAIClient(
      process.env.AZURE_OPENAI_ENDPOINT,
      new AzureKeyCredential(process.env.AZURE_OPENAI_KEY)
    );

    this.conversationHistory = new Map();
    this.setupTools();
    this.setupResources();
  }

  setupTools() {
    this.server.setRequestHandler('tools/list', async () => {
      return {
        tools: [
          {
            name: 'analyze_document',
            description: 'Analyser un document et répondre aux questions',
            inputSchema: {
              type: 'object',
              properties: {
                documentContent: { type: 'string', description: 'Contenu du document' },
                question: { type: 'string', description: 'Question sur le document' },
                conversationId: { type: 'string', description: 'ID de la conversation' }
              },
              required: ['documentContent', 'question']
            }
          },
          {
            name: 'generate_summary',
            description: 'Générer un résumé du document',
            inputSchema: {
              type: 'object',
              properties: {
                documentContent: { type: 'string', description: 'Contenu du document' },
                style: { 
                  type: 'string', 
                  description: 'Style du résumé',
                  enum: ['executive', 'detailed', 'bullet']
                }
              },
              required: ['documentContent']
            }
          },
          {
            name: 'compare_documents',
            description: 'Comparer deux documents',
            inputSchema: {
              type: 'object',
              properties: {
                document1: { type: 'string', description: 'Premier document' },
                document2: { type: 'string', description: 'Deuxième document' },
                aspects: { type: 'string', description: 'Aspects à comparer' }
              },
              required: ['document1', 'document2']
            }
          }
        ]
      };
    });

    this.server.setRequestHandler('tools/call', async (request) => {
      const { name, arguments: args } = request.params;

      switch (name) {
        case 'analyze_document':
          return await this.analyzeDocument(args.documentContent, args.question, args.conversationId);
        case 'generate_summary':
          return await this.generateSummary(args.documentContent, args.style);
        case 'compare_documents':
          return await this.compareDocuments(args.document1, args.document2, args.aspects);
        default:
          throw new Error(`Tool ${name} not found`);
      }
    });
  }

  async analyzeDocument(documentContent, question, conversationId) {
    try {
      const messages = [
        {
          role: "system",
          content: `Tu es un assistant expert en analyse de documents. 
                   Analyse le document fourni et réponds de manière précise et structurée.`
        },
        {
          role: "user",
          content: `Document:\n${documentContent}\n\nQuestion: ${question}`
        }
      ];

      // Ajouter l'historique si disponible
      if (conversationId && this.conversationHistory.has(conversationId)) {
        const history = this.conversationHistory.get(conversationId);
        messages.splice(1, 0, ...history);
      }

      const response = await this.client.getChatCompletions(
        process.env.AZURE_OPENAI_DEPLOYMENT_NAME,
        messages,
        {
          temperature: 0.7,
          maxTokens: 800,
        }
      );

      const answer = response.choices[0].message.content;

      // Sauvegarder dans l'historique
      if (conversationId) {
        const history = this.conversationHistory.get(conversationId) || [];
        history.push(
          { role: "user", content: question },
          { role: "assistant", content: answer }
        );
        this.conversationHistory.set(conversationId, history.slice(-10));
      }

      return {
        content: [{
          type: 'text',
          text: answer,
        }],
      };
    } catch (error) {
      return {
        content: [{
          type: 'text',
          text: `Error: ${error.message}`,
        }],
        isError: true,
      };
    }
  }

  async generateSummary(documentContent, style = "executive") {
    try {
      const stylePrompts = {
        executive: "Crée un résumé exécutif concis avec les points clés",
        detailed: "Crée un résumé détaillé avec toutes les sections importantes",
        bullet: "Crée un résumé en points avec les éléments essentiels",
      };

      const response = await this.client.getChatCompletions(
        process.env.AZURE_OPENAI_DEPLOYMENT_NAME,
        [
          {
            role: "system",
            content: stylePrompts[style] || stylePrompts.executive
          },
          {
            role: "user",
            content: `Document à résumer:\n${documentContent}`
          }
        ],
        {
          temperature: 0.5,
          maxTokens: 500,
        }
      );

      return {
        content: [{
          type: 'text',
          text: response.choices[0].message.content,
        }],
      };
    } catch (error) {
      return {
        content: [{
          type: 'text',
          text: `Error: ${error.message}`,
        }],
        isError: true,
      };
    }
  }

  async compareDocuments(document1, document2, aspects) {
    try {
      const response = await this.client.getChatCompletions(
        process.env.AZURE_OPENAI_DEPLOYMENT_NAME,
        [
          {
            role: "system",
            content: "Compare ces deux documents en identifiant les similitudes et différences"
          },
          {
            role: "user",
            content: `Document 1:\n${document1}\n\nDocument 2:\n${document2}\n\nAspects à comparer: ${aspects || 'tous'}`
          }
        ],
        {
          temperature: 0.6,
          maxTokens: 1000,
        }
      );

      return {
        content: [{
          type: 'text',
          text: response.choices[0].message.content,
        }],
      };
    } catch (error) {
      return {
        content: [{
          type: 'text',
          text: `Error: ${error.message}`,
        }],
        isError: true,
      };
    }
  }

  setupResources() {
    this.server.setRequestHandler('resources/list', async () => {
      return {
        resources: Array.from(this.conversationHistory.keys()).map(id => ({
          uri: `conversation://${id}`,
          name: `Conversation ${id}`,
          mimeType: 'application/json',
        })),
      };
    });

    this.server.setRequestHandler('resources/read', async (request) => {
      const conversationId = request.params.uri.replace('conversation://', '');
      const history = this.conversationHistory.get(conversationId) || [];
      
      return {
        contents: [{
          uri: request.params.uri,
          mimeType: 'application/json',
          text: JSON.stringify(history, null, 2),
        }],
      };
    });
  }

  async start() {
    const transport = new StdioServerTransport();
    await this.server.connect(transport);
    console.error('OpenAI MCP Server started');
  }
}

// Démarrer le serveur
const server = new OpenAIMCP();
server.start().catch(console.error);
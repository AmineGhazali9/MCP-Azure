import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { spawn } from 'child_process';
import express from 'express';
import cors from 'cors';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import dotenv from 'dotenv';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

class MCPOrchestrator {
  constructor() {
    this.servers = new Map();
    this.clients = new Map();
    this.app = express();
    this.setupExpress();
  }

  setupExpress() {
    this.app.use(cors());
    this.app.use(express.json({ limit: '50mb' }));
    this.app.use(express.static('public'));

    // Routes API
    this.app.post('/api/process-document', async (req, res) => {
      try {
        const { fileName, fileContent } = req.body;
        const result = await this.processDocument(fileContent, fileName);
        res.json(result);
      } catch (error) {
        res.status(500).json({ error: error.message });
      }
    });

    this.app.post('/api/ask-question', async (req, res) => {
      try {
        const { documentContent, question, conversationId } = req.body;
        const answer = await this.askQuestion(documentContent, question, conversationId);
        res.json({ answer });
      } catch (error) {
        res.status(500).json({ error: error.message });
      }
    });

    this.app.get('/api/services-status', (req, res) => {
      const status = {};
      for (const [name, client] of this.clients.entries()) {
        status[name] = client ? 'connected' : 'disconnected';
      }
      res.json(status);
    });
  }

  async connectToServer(name, command, args = []) {
    console.log(`🔌 Connexion au serveur MCP: ${name}`);
    
    try {
      const transport = new StdioClientTransport({
        command,
        args,
      });

      const client = new Client({
        name: 'pdf-intelligence-orchestrator',
        version: '1.0.0',
      }, {
        capabilities: {},
      });

      await client.connect(transport);
      
      this.clients.set(name, client);
      console.log(`✅ ${name} connecté avec succès`);
      
      return client;
    } catch (error) {
      console.error(`❌ Erreur connexion ${name}:`, error);
      throw error;
    }
  }

  async initialize() {
    // Connecter tous les serveurs MCP
    const serversPath = path.join(__dirname, 'servers');
    
    await this.connectToServer('document-intelligence', 'node', [
      path.join(serversPath, 'document-intelligence-mcp.js')
    ]);
    
    await this.connectToServer('openai', 'node', [
      path.join(serversPath, 'openai-mcp.js')
    ]);
    
    await this.connectToServer('storage', 'node', [
      path.join(serversPath, 'storage-mcp.js')
    ]);
    
    console.log('🚀 Tous les serveurs MCP sont connectés!');
  }

  async processDocument(fileContent, fileName) {
    console.log(`\n📄 Traitement du document: ${fileName}`);
    
    // 1. Upload vers Azure Blob Storage
    console.log('1️⃣ Upload vers Azure Storage...');
    const storageClient = this.clients.get('storage');
    const uploadResult = await storageClient.callTool('upload_document', {
      fileName: fileName,
      fileContent: fileContent,
      metadata: {
        uploadTime: new Date().toISOString(),
        source: 'mcp-demo',
      }
    });
    
    const uploadData = JSON.parse(uploadResult.content[0].text);
    console.log(`   ✓ Document uploadé: ${uploadData.url}`);
    
    // 2. Générer une URL SAS pour accéder au document
    const sasResult = await storageClient.callTool('generate_sas_url', {
      fileName: fileName,
      expiryMinutes: 120
    });
    
    const sasUrl = sasResult.content[0].text;
    
    // 3. Extraire le texte avec Document Intelligence
    console.log('2️⃣ Extraction du texte avec Document Intelligence...');
    const docIntelClient = this.clients.get('document-intelligence');
    const extractResult = await docIntelClient.callTool('extract_text', {
      documentUrl: sasUrl,
    });
    
    const extractData = JSON.parse(extractResult.content[0].text);
    console.log(`   ✓ Extraction réussie: ${extractData.pages} pages, ${extractData.tables} tableaux`);
    
    // 4. Générer un résumé avec OpenAI
    console.log('3️⃣ Génération du résumé avec Azure OpenAI...');
    const openaiClient = this.clients.get('openai');
    const summaryResult = await openaiClient.callTool('generate_summary', {
      documentContent: extractData.text,
      style: 'executive',
    });
    
    console.log(`   ✓ Résumé généré avec succès`);
    
    return {
      documentUrl: sasUrl,
      documentContent: extractData.text,
      summary: summaryResult.content[0].text,
      metadata: {
        pages: extractData.pages,
        tables: extractData.tables,
        fileName,
      }
    };
  }

  async askQuestion(documentContent, question, conversationId) {
    console.log(`\n❓ Question: ${question}`);
    
    const openaiClient = this.clients.get('openai');
    const result = await openaiClient.callTool('analyze_document', {
      documentContent,
      question,
      conversationId,
    });
    
    return result.content[0].text;
  }

  async start() {
    try {
      await this.initialize();
      
      const port = process.env.PORT || 3000;
      this.app.listen(port, () => {
        console.log(`\n🌐 Serveur démarré sur http://localhost:${port}`);
        console.log(`📁 Interface web disponible sur http://localhost:${port}`);
      });
    } catch (error) {
      console.error('❌ Erreur au démarrage:', error);
      process.exit(1);
    }
  }
}

// Démarrer l'orchestrateur
const orchestrator = new MCPOrchestrator();
orchestrator.start().catch(console.error);
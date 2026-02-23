
# Razor EVA AI - Python Core

This is the standalone Python implementation of the Razor EVA AI tactical assistant.

## Features
- **Ultra-Low Latency Audio**: Real-time voice processing using Gemini 2.5 Flash Native Audio.
- **Neural Personas**: Support for multiple identities including human-like and "unfiltered" variants.
- **System Integration**: Controls media playback and opens web applications/URLs directly from voice commands.
- **Tactical Visualizer**: Terminal-based ASCII visualizer with color coding per persona.

## Setup

1. **Install Dependencies**:
   ```bash
   pip install -r requirements-desktop.txt
   ```

2. **Environment Configuration**:
   Create a `.env` file in the root directory:
   ```env
   API_KEY=your_google_gemini_api_key
   ```

3. **Run**:
   ```bash
   python razor.py
   ```

## Personas
- **RAZOR**: Default tactical assistant.
- **AXEL/VIPER**: Rude/Unfiltered units for an aggressive experience.
- **LIAM/AVA**: High-fidelity human simulation.

## Commands
Ask RAZOR to:
- "Open YouTube"
- "Play my favorite track on Spotify"
- "What's the best build for Elden Ring?"
- "Explain the ending of Akira."

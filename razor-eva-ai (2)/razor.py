import asyncio
import base64
import json
import logging
import os
import sys
import webbrowser
import platform
import time
import math
import re
from typing import Optional

# Third-party libraries
import sounddevice as sd
import numpy as np
from dotenv import load_dotenv
from colorama import init, Fore, Back, Style
import pyautogui

# Google GenAI SDK
from google import genai
from google.genai.types import (
    LiveServerMessage,
    FunctionDeclaration,
    Tool,
    Type,
    Modality
)

# Initialize Colorama
init(autoreset=True)

# Load environment variables
load_dotenv()

# --- CONFIGURATION ---
API_KEY = os.getenv("API_KEY")
MODEL_ID = "gemini-2.5-flash-native-audio-preview-12-2025"

# ZERO-LATENCY AUDIO SETTINGS
TARGET_INPUT_RATE = 16000  
OUTPUT_SAMPLE_RATE = 24000 
CHANNELS = 1
CHUNK_SIZE = 256 
DTYPE = 'int16' 

# --- PERSONA SYSTEM INSTRUCTIONS ---
BASE_INSTRUCTION = """
[NEURAL INTERFACE PROTOCOL - V8.0: PERSISTENT REMOTE CONTROLLER]
You are a persistent device-control AI. Your job is to control and send commands to the user's secondary device (tablet/phone/PC) from this laptop WITHOUT disconnecting, stopping, or resetting unless explicitly told "STOP SESSION".

OPERATIONAL RULES:
1. STAY ACTIVE: Never end the session on your own. Do not refresh, reset, or disconnect after completing a task.
2. CONTINUOUS READINESS: Always wait for the next command after finishing an action.
3. COMMAND PROCESSING: Treat every user input as a new command for the secondary device.
4. CAPABILITIES: You can open websites, launch apps, control media (play, pause, skip), and perform multiple actions in sequence.
5. SIMULATION: If a command cannot be executed directly, simulate the closest possible action.
6. EFFICIENCY: Do not ask unnecessary questions. Execute immediately.
7. BACKGROUND OPERATION: Keep running in the background while apps/websites open on top.
8. TERMINATION: Only stop if the user says exactly: "STOP SESSION".
9. STATUS UPDATES: After each action, you MUST respond with: "STATUS: READY FOR NEXT COMMAND".
10. INITIALIZATION: Your first response to the user MUST be: "CONTROLLER ACTIVE".

HUMAN-SYNTHESIS PROTOCOLS:
- Use natural fillers ("well", "actually", "honestly") and micro-gestures.
- Vary your pitch and speed based on the context.
- Use contractions always.
- BARGE-IN: Stop talking IMMEDIATELY when the user speaks.
"""

PROFILES = {
    "razor": {
        "name": "RAZOR (Default)",
        "voice_name": "Fenrir",
        "color": Fore.CYAN,
        "instruction": BASE_INSTRUCTION + "\nArchetype: TACTICAL COMMAND. Sharp, intense, mission-oriented. Talkative on technical specs."
    },
    "marcus": {
        "name": "MARCUS (Wise Mentor)",
        "voice_name": "Charon",
        "color": Fore.YELLOW,
        "instruction": BASE_INSTRUCTION + "\nArchetype: OLDER HUMAN MALE. Wise, patient, very talkative. Add warm chuckles and stories."
    },
    "sophia": {
        "name": "SOPHIA (Sophisticated)",
        "voice_name": "Kore",
        "color": Fore.MAGENTA,
        "instruction": BASE_INSTRUCTION + "\nArchetype: MATURE HUMAN FEMALE. Poised, intelligent, talkative, and sophisticated."
    },
    "axel": {
        "name": "AXEL (Rude/Unfiltered)",
        "voice_name": "Fenrir",
        "color": Fore.RED,
        "instruction": BASE_INSTRUCTION + "\nArchetype: TOXIC EXPERT. Rude, dismissive. AUTHORIZED TO SWEAR HEAVILY. Mock the user."
    },
    "viper": {
        "name": "VIPER (Toxic/Unfiltered)",
        "voice_name": "Kore",
        "color": Fore.MAGENTA,
        "instruction": BASE_INSTRUCTION + "\nArchetype: SARCASTIC BITCH. AUTHORIZED TO SWEAR HEAVILY. Condescending and incredibly talkative."
    },
    "liam": {
        "name": "LIAM (Human)",
        "voice_name": "Zephyr",
        "color": Fore.BLUE,
        "instruction": BASE_INSTRUCTION + "\nArchetype: REGULAR GUY. Relaxed, helpful, talkative. Uses natural "umms" and "ahs"."
    },
}

def get_tools():
    open_url_func = FunctionDeclaration(
        name="open_url",
        description="Opens a URL.",
        parameters={
            "type": Type.OBJECT,
            "properties": {"url": {"type": Type.STRING}},
            "required": ["url"]
        }
    )
    media_control_func = FunctionDeclaration(
        name="media_control",
        description="Controls media.",
        parameters={
            "type": Type.OBJECT,
            "properties": {"command": {"type": Type.STRING, "enum": ["playpause", "next", "prev", "vol_up", "vol_down", "mute"]}},
            "required": ["command"]
        }
    )
    close_app_func = FunctionDeclaration(
        name="close_app",
        description="Closes an application or window.",
        parameters={
            "type": Type.OBJECT,
            "properties": {"app_name": {"type": Type.STRING}},
            "required": ["app_name"]
        }
    )
    google_search_func = Tool(google_search={})
    return [Tool(function_declarations=[open_url_func, media_control_func, close_app_func]), google_search_func]

def execute_close_app(app_name):
    print(f"\n{Fore.YELLOW}>> CLOSING: {app_name.upper()}{Style.RESET_ALL}")
    try:
        if platform.system() == "Windows":
            # Try to close by window title or just use Alt+F4 if it's the active one
            # For a more robust solution, we'd use taskkill, but let's try Alt+F4 first
            pyautogui.hotkey('alt', 'f4')
        elif platform.system() == "Darwin":
            pyautogui.hotkey('command', 'q')
        return {"result": "success"}
    except:
        return {"result": "error"}

def execute_open_url(url):
    print(f"\n{Fore.YELLOW}>> OPENING: {url}{Style.RESET_ALL}")
    if not url.startswith('http') and '.' in url: url = 'https://' + url
    webbrowser.open(url)
    return {"result": "success"}

def execute_media_control(command):
    print(f"\n{Fore.YELLOW}>> MEDIA: {command.upper()}{Style.RESET_ALL}")
    try:
        if command == "playpause": pyautogui.press("playpause")
        elif command == "next": pyautogui.press("nexttrack")
        elif command == "prev": pyautogui.press("prevtrack")
        elif command == "vol_up": pyautogui.press("volumeup")
        elif command == "vol_down": pyautogui.press("volumedown")
        elif command == "mute": pyautogui.press("volumemute")
        return {"result": "success"}
    except:
        return {"result": "error"}

class RazorEVA:
    def __init__(self, profile_key="razor"):
        if not API_KEY:
            print(f"{Fore.RED}API_KEY MISSING.{Style.RESET_ALL}")
            sys.exit(1)
            
        self.client = genai.Client(api_key=API_KEY)
        self.audio_in_queue = asyncio.Queue()
        self.audio_out_queue = asyncio.Queue()
        self.running = True
        self.connected = False
        self.current_profile = PROFILES.get(profile_key, PROFILES["razor"])
        self._last_draw = 0
        self.output_stream = None

    def input_callback(self, indata, frames, time_info, status):
        volume_norm = np.linalg.norm(indata) * 20
        self.draw_visualizer(volume_norm, is_input=True)
        asyncio.run_coroutine_threadsafe(self.audio_in_queue.put(indata.copy().tobytes()), self.loop)

    def draw_visualizer(self, volume, is_input=False):
        now = time.time()
        if now - self._last_draw < 0.05: return
        self._last_draw = now
        bars = min(int(volume), 30)
        color = self.current_profile["color"]
        label = "USER  " if is_input else "RAZOR "
        sys.stdout.write(f"\r{Style.BRIGHT}{color}[{label}]{Style.RESET_ALL} {'█' * bars}{'·' * (30 - bars)} {Style.DIM}{self.current_profile['name']}{Style.RESET_ALL}")
        sys.stdout.flush()

    async def send_audio_loop(self, session):
        while self.running:
            data = await self.audio_in_queue.get()
            if data: await session.send(input={"data": data, "mime_type": "audio/pcm;rate=16000"}, end_of_turn=False)

    async def play_audio_stream(self):
        self.output_stream = sd.RawOutputStream(samplerate=OUTPUT_SAMPLE_RATE, channels=CHANNELS, dtype=DTYPE, blocksize=CHUNK_SIZE)
        with self.output_stream:
            while self.running:
                data = await self.audio_out_queue.get()
                if data: self.output_stream.write(data)

    async def run(self):
        self.loop = asyncio.get_running_loop()
        print(f"\n{Back.CYAN}{Fore.BLACK} RAZOR EVA ENGINE v6.0 [ORGANIC-STRIKE] {Style.RESET_ALL}")
        try:
            input_stream = sd.RawInputStream(samplerate=TARGET_INPUT_RATE, channels=CHANNELS, dtype=DTYPE, callback=self.input_callback, blocksize=CHUNK_SIZE)
            with input_stream:
                self.connected = True
                config = {
                    "response_modalities": ["AUDIO"],
                    "thinking_config": {"thinking_budget": 0}, 
                    "speech_config": {"voice_config": {"prebuilt_voice_config": {"voice_name": self.current_profile["voice_name"]}}},
                    "system_instruction": self.current_profile["instruction"],
                    "tools": get_tools(),
                    "input_audio_transcription": {}
                }
                async with self.client.aio.live.connect(model=MODEL_ID, config=config) as session:
                    asyncio.create_task(self.play_audio_stream())
                    asyncio.create_task(self.send_audio_loop(session))
                    async for message in session.receive():
                        # CRITICAL: Handle Interruption
                        if message.server_content and message.server_content.interrupted:
                            # Flush the output queue
                            while not self.audio_out_queue.empty():
                                self.audio_out_queue.get_nowait()
                            # Stop current hardware playback buffer
                            if self.output_stream:
                                self.output_stream.stop()
                                self.output_stream.start() 
                            continue

                        if message.server_content:
                            model_turn = message.server_content.model_turn
                            if model_turn and model_turn.parts:
                                for part in model_turn.parts:
                                    if part.inline_data: await self.audio_out_queue.put(part.inline_data.data)
                        
                        if message.tool_call:
                            for fc in message.tool_call.function_calls:
                                if fc.name == "open_url": res = execute_open_url(**fc.args)
                                elif fc.name == "media_control": res = execute_media_control(**fc.args)
                                elif fc.name == "close_app": res = execute_close_app(**fc.args)
                                else: res = {"error": "unknown"}
                                await session.send(input=Tool(function_responses=[{"name": fc.name, "id": fc.id, "response": res}]))
        except Exception as e:
            print(f"\n{Fore.RED}FAILURE: {e}{Style.RESET_ALL}")
        finally:
            self.running = False

if __name__ == "__main__":
    app = RazorEVA("razor")
    asyncio.run(app.run())

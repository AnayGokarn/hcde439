// Serial speed; must match Serial.begin() in the Arduino firmware
const BAUD_RATE = 9600;
// analogRead() value when the joystick is resting in the middle (1023 / 2 is about 512)
const CENTER = 512;
// Readings within this distance of CENTER count as "not moving" so the circle doesn't drift
const DEAD_ZONE = 50;
// Fastest the circle can move, in pixels per frame, when the joystick is pushed all the way
const MAX_SPEED = 8;
// Set to -1 to flip left/right if the joystick is mounted the other way
const X_DIRECTION = 1;
// Set to -1 to flip up/down if the joystick is mounted the other way
const Y_DIRECTION = 1;
// Ignore a second button press that comes sooner than this many milliseconds (switch bounce)
const DEBOUNCE_MS = 250;
// Width of the drawn line in pixels
const BRUSH_SIZE = 6;
// Size of the cursor circle in pixels
const CURSOR_SIZE = 20;

// The serial port object and the Connect button
let port, connectBtn;
// The Clear button
let clearBtn;
// An off-screen layer that keeps the drawing, so the trail stays when the cursor moves
let drawingLayer;
// Current position of the cursor circle
let cursorX, cursorY;
// Where the cursor was on the last frame (the start of the next line segment)
let prevX, prevY;
// Latest joystick readings from the Arduino (start at the center so nothing moves)
let joyX = CENTER;
// Latest up/down reading
let joyY = CENTER;
// Whether the joystick button was pressed in the last reading (used to detect a new press)
let wasPressed = false;
// Time of the last mode change, used for debouncing
let lastToggleTime = 0;
// true = the circle leaves a trail, false = the circle moves without drawing
let drawingMode = false;

function setup() {
  // Make a canvas the size of the browser window
  createCanvas(windowWidth, windowHeight);
  // Make the off-screen drawing layer the same size
  drawingLayer = createGraphics(windowWidth, windowHeight);
  // Start the cursor in the middle of the screen (x)
  cursorX = width / 2;
  // Start the cursor in the middle of the screen (y)
  cursorY = height / 2;
  // The previous position starts at the same spot (x)
  prevX = cursorX;
  // The previous position starts at the same spot (y)
  prevY = cursorY;
  // Set up the serial port and the buttons
  setupSerial();
}

function draw() {
  // If the port is open, read every new line the Arduino has sent
  if (port.opened()) {
    // Handle all the waiting readings
    readSerial();
  }

  // Work out how far the cursor should move left/right this frame
  let dx = joystickToSpeed(joyX) * X_DIRECTION;
  // Work out how far the cursor should move up/down this frame
  let dy = joystickToSpeed(joyY) * Y_DIRECTION;
  // Move the cursor and keep it inside the window (x)
  cursorX = constrain(cursorX + dx, 0, width);
  // Move the cursor and keep it inside the window (y)
  cursorY = constrain(cursorY + dy, 0, height);

  // Only add to the drawing when drawing mode is on
  if (drawingMode) {
    // Use a dark blue color for the line
    drawingLayer.stroke(30, 60, 140);
    // Set the line thickness
    drawingLayer.strokeWeight(BRUSH_SIZE);
    // Round the line ends so the segments join smoothly
    drawingLayer.strokeCap(ROUND);
    // Draw a line from where the cursor was to where it is now
    drawingLayer.line(prevX, prevY, cursorX, cursorY);
  }
  // Remember this position for the next frame (x)
  prevX = cursorX;
  // Remember this position for the next frame (y)
  prevY = cursorY;

  // Clear the screen with an off-white background
  background(250, 248, 240);
  // Paint the saved drawing on top of the background
  image(drawingLayer, 0, 0);
  // Draw the cursor circle on top of the drawing
  drawCursor();
  // Draw the status text in the corner
  drawStatus();
}

// Reads all complete lines from the Arduino and handles each one
function readSerial() {
  // Read one line (everything up to the newline character)
  let line = port.readUntil("\n");
  // Keep going while there are full lines waiting
  while (line.length > 0) {
    // Remove the newline and split "x,y,pressed" into three parts
    let parts = line.trim().split(",");
    // Only use lines that have all three values
    if (parts.length === 3) {
      // Save the left/right reading as a number
      joyX = Number(parts[0]);
      // Save the up/down reading as a number
      joyY = Number(parts[1]);
      // The button is pressed if the third value is 1
      let pressed = parts[2] === "1";
      // A new press is when the button is down now but was up in the last reading
      if (pressed && !wasPressed) {
        // Switch between drawing and moving
        toggleDrawingMode();
      }
      // Remember the button state for the next reading
      wasPressed = pressed;
    }
    // Try to read the next line
    line = port.readUntil("\n");
  }
}

// Turns a joystick reading (0 to 1023) into a speed in pixels per frame
function joystickToSpeed(reading) {
  // How far the stick is from the middle (-512 to 511)
  let offset = reading - CENTER;
  // Inside the dead zone the cursor stays still
  if (abs(offset) < DEAD_ZONE) {
    // No movement
    return 0;
  }
  // Scale the distance past the dead zone to 0..MAX_SPEED, keeping the direction (+ or -)
  return sign(offset) * map(abs(offset), DEAD_ZONE, CENTER, 0, MAX_SPEED, true);
}

// Returns 1 for positive numbers and -1 for negative numbers
function sign(n) {
  // Check the sign and return the matching direction
  return n > 0 ? 1 : -1;
}

// Switches drawing mode on/off and tells the Arduino so the LED matches
function toggleDrawingMode() {
  // Ignore presses that come too soon after the last one (switch bounce)
  if (millis() - lastToggleTime < DEBOUNCE_MS) return;
  // Save when this toggle happened
  lastToggleTime = millis();
  // Flip the mode
  drawingMode = !drawingMode;
  // Start the new line from the current spot so it doesn't connect to an old point (x)
  prevX = cursorX;
  // Same for y
  prevY = cursorY;
  // Send the new mode to the Arduino
  sendModeToArduino();
}

// Sends '1' (drawing, LED on) or '0' (not drawing, LED off) to the Arduino
function sendModeToArduino() {
  // Only send if the port is open
  if (port.opened()) {
    // Write one character: '1' or '0'
    port.write(drawingMode ? "1" : "0");
  }
}

// Draws the cursor: filled when drawing, an outline when just moving
function drawCursor() {
  // Check which mode we're in
  if (drawingMode) {
    // Drawing: solid red-orange circle
    fill(240, 80, 50);
    // No outline
    noStroke();
  } else {
    // Moving: no fill
    noFill();
    // Gray outline
    stroke(120);
    // Outline thickness
    strokeWeight(2);
  }
  // Draw the circle at the cursor position
  circle(cursorX, cursorY, CURSOR_SIZE);
}

// Shows the mode, the raw joystick readings, and the keyboard controls
function drawStatus() {
  // No outline on the text
  noStroke();
  // Dark gray text
  fill(60);
  // Text size in pixels
  textSize(14);
  // Line 1: the current mode
  text("Mode: " + (drawingMode ? "DRAWING (LED on)" : "MOVING (LED off)"), 10, 60);
  // Line 2: the raw analogRead() values from the Arduino
  text("Joystick x: " + joyX + "   y: " + joyY, 10, 80);
  // Line 3: the keyboard controls
  text("Press the joystick or SPACE to toggle drawing  |  C = clear", 10, 100);
}

// Runs whenever a key is pressed
function keyPressed() {
  // The space bar does the same thing as pressing the joystick
  if (key === " ") {
    // Switch drawing mode (this also turns the LED on/off)
    toggleDrawingMode();
  }
  // The C key clears the drawing
  if (key === "c" || key === "C") {
    // Erase the drawing layer
    clearDrawing();
  }
}

// Erases everything that has been drawn
function clearDrawing() {
  // Make the drawing layer fully transparent again
  drawingLayer.clear();
}

// Keeps the canvas the size of the window without losing the drawing
function windowResized() {
  // Resize the visible canvas
  resizeCanvas(windowWidth, windowHeight);
  // Make a new drawing layer at the new size
  let newLayer = createGraphics(windowWidth, windowHeight);
  // Copy the old drawing onto the new layer
  newLayer.image(drawingLayer, 0, 0);
  // Use the new layer from now on
  drawingLayer = newLayer;
}

// Creates the serial port and the Connect / Clear buttons
function setupSerial() {
  // Create the serial port object
  port = createSerial();
  // Get the ports this page has been allowed to use before
  let usedPorts = usedSerialPorts();
  // If there is one, reconnect to it automatically
  if (usedPorts.length > 0) {
    // Open the first saved port
    port.open(usedPorts[0], BAUD_RATE);
  }
  // Make the Connect button
  connectBtn = createButton("Connect to Arduino");
  // Put it in the top-left corner
  connectBtn.position(10, 10);
  // Run onConnectButtonClicked() when it is clicked
  connectBtn.mouseClicked(onConnectButtonClicked);
  // Make the Clear button
  clearBtn = createButton("Clear");
  // Put it next to the Connect button
  clearBtn.position(190, 10);
  // Clear the drawing when it is clicked
  clearBtn.mouseClicked(clearDrawing);
  // Update the Connect button's text every half second to match the port state
  setInterval(updateConnectButton, 500);
}

// Shows "Disconnect" when connected and "Connect to Arduino" when not
function updateConnectButton() {
  // Pick the label from the port state
  connectBtn.html(port.opened() ? "Disconnect" : "Connect to Arduino");
}

// Opens or closes the port when the Connect button is clicked
function onConnectButtonClicked() {
  // If the port is closed, open it
  if (!port.opened()) {
    // Ask the browser to pick a port and open it
    port.open(BAUD_RATE);
  } else {
    // Turn drawing mode off before leaving
    drawingMode = false;
    // Tell the Arduino to turn the LED off
    sendModeToArduino();
    // Close the port
    port.close();
  }
}

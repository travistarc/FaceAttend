// Password visibility toggle functionality
document.addEventListener('DOMContentLoaded', function() {
    // Find all password input fields
    const passwordFields = document.querySelectorAll('input[type="password"]');
    
    passwordFields.forEach(function(field) {
        // Create the toggle button
        const toggleButton = document.createElement('button');
        toggleButton.type = 'button';
        toggleButton.className = 'btn btn-sm btn-outline-secondary password-toggle';
        
        // Use icon element with classes instead of innerHTML
        const iconElement = document.createElement('i');
        iconElement.className = 'fas fa-eye';
        toggleButton.appendChild(iconElement);
        
        toggleButton.style.position = 'absolute';
        toggleButton.style.right = '5px';
        toggleButton.style.top = '50%';
        toggleButton.style.transform = 'translateY(-50%)';
        toggleButton.style.border = 'none';
        toggleButton.style.background = 'transparent';
        toggleButton.style.zIndex = '10';
        toggleButton.setAttribute('title', 'Show Password');
        
        // Find the appropriate container for the toggle button
        // In most cases, the immediate parent is the input-group-merge
        let container = field.parentElement;
        
        // If the parent has input-group-merge class, it's properly structured
        // Otherwise, we need to find the closest input-group div
        if (!container.classList.contains('input-group-merge')) {
            container = field.closest('.input-group') || container;
        }
        
        // Ensure the container has relative positioning
        if (getComputedStyle(container).position === 'static') {
            container.style.position = 'relative';
        }
        
        // Add toggle functionality
        toggleButton.addEventListener('click', function(e) {
            e.preventDefault(); // Prevent form submission
            e.stopPropagation(); // Stop event bubbling
            
            if (field.type === 'password') {
                field.type = 'text';
                // Update icon using classes
                iconElement.className = 'fas fa-eye-slash';
                toggleButton.setAttribute('title', 'Hide Password');
            } else {
                field.type = 'password';
                // Update icon using classes
                iconElement.className = 'fas fa-eye'; 
                toggleButton.setAttribute('title', 'Show Password');
            }
        });
        
        // Add the button to the container
        container.appendChild(toggleButton);
    });
}); 